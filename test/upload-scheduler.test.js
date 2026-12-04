const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function uploadHarness(entries) {
    const requests = [],
        timers = [];
    let active = 0,
        maximum = 0,
        finalized = 0;
    const axios = {
        patch: async () => {
            finalized++;
            return { data: 'ok' };
        },
        post: () => {
            active++;
            maximum = Math.max(maximum, active);
            return new Promise((resolve, reject) =>
                requests.push({
                    resolve: () => {
                        active--;
                        resolve({ data: 'ok' });
                    },
                    reject: () => {
                        active--;
                        reject(new Error('Connection lost'));
                    },
                })
            );
        },
    };
    const source = fs.readFileSync(require.resolve('../ui/src/Upload.vue'), 'utf8');
    const script = source.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
    const exports = {};
    vm.runInNewContext(
        ts.transpileModule(script, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        }).outputText,
        {
            exports,
            module: { exports },
            FormData: class {
                append() {
                    // The transport stub only tracks request scheduling.
                }
            },
            setTimeout: (callback) => timers.push(callback),
            require: (name) => {
                if (name === 'vue') return { defineComponent: (value) => value };
                if (name === 'vuex') return { mapState: () => ({}) };
                if (name === './axios.instance') return { __esModule: true, default: axios };
                if (name === './filters') return {};
                if (name === 'element-plus') return { ElNotification: () => undefined };
                throw new Error(`Unexpected import ${name}`);
            },
        }
    );
    const definition = exports.default;
    const state = {
        ...definition.data(),
        ...definition.methods,
        config: { apihost: 'http://fixture.invalid' },
        session: { _id: 'fixture' },
        pendingFiles: new Set(entries),
        ezbids: { datasetDescription: {} },
    };
    state.$store = { state: { ezbids: state.ezbids } };
    state.processFiles = state.processFiles.bind(state);
    state.done = state.done.bind(state);
    return { state, requests, timers, maximum: () => maximum, finalized: () => finalized };
}
const flush = () => new Promise(setImmediate);
const entry = (i) => ({
    path: `folder/${i}.dcm`,
    retries: 0,
    handle: { getFile: async () => ({ size: 100, lastModified: 0 }) },
});

test('overlapping callbacks reserve at most four upload slots, then drain every file', async () => {
    const entries = Array.from({ length: 2501 }, (_, i) => entry(i));
    const h = uploadHarness(entries);
    await Promise.all(Array.from({ length: 12 }, () => h.state.processFiles()));
    assert.equal(h.requests.length, 4);
    assert.equal(h.state.preparingBatches, 0);
    let completed = 0;
    for (let rounds = 0; rounds < 15 && h.state.pendingFiles.size; rounds++) {
        for (const callback of h.timers.splice(0)) callback();
        while (completed < h.requests.length) h.requests[completed++].resolve();
        await flush();
    }
    assert.equal(h.maximum(), 4);
    assert.equal(h.state.uploadedCount, entries.length);
    assert.equal(h.state.pendingFiles.size, 0);
    assert.equal(h.finalized(), 1);
    assert(entries.every((e) => !e.file && !e.handle));
});

test('an unreadable file is reported without discarding other files in its batch', async () => {
    const bad = entry('unreadable');
    bad.handle.getFile = async () => {
        throw new Error('Permission denied');
    };
    const h = uploadHarness([entry(1), bad, entry(2)]);
    await h.state.processFiles();
    assert.equal(h.requests.length, 1);
    assert.equal(h.state.batches[0].entries.length, 2);
    assert.equal(h.state.failedFiles[0].path, bad.path);
    assert.equal(h.state.failedFiles[0].error, 'Permission denied');
    h.requests[0].resolve();
    await flush();
    assert.equal(h.state.uploadedCount, 2);
    assert.equal(h.state.preparingBatches, 0);
    assert.equal(h.finalized(), 0);
});

test('a failed transfer releases its files for retry without counting them as uploaded', async () => {
    const h = uploadHarness([entry(1)]);
    await h.state.processFiles();
    h.requests[0].reject();
    await flush();
    assert.equal(h.state.uploadedCount, 0);
    assert.equal(h.state.pendingFiles.size, 1);
    assert.equal(h.state.batches[0].status, 'failed');
    for (const callback of h.timers.splice(0)) callback();
    await flush();
    assert.equal(h.requests.length, 2);
    h.requests[1].resolve();
    await flush();
    assert.equal(h.state.uploadedCount, 1);
    assert.equal(h.finalized(), 1);
});
