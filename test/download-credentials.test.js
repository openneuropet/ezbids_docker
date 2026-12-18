const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function component(relative, bindings, globals = {}) {
    const text = fs.readFileSync(path.resolve(__dirname, '../ui/src', relative), 'utf8');
    const script = text.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
    const code = ts.transpileModule(script, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const exports = {};
    vm.runInNewContext(code, {
        exports,
        module: { exports },
        console,
        ...globals,
        require: (name) => {
            if (name === 'vue') return { defineComponent: (definition) => definition, markRaw: (value) => value };
            if (name === 'vuex') return { mapState: () => ({}), mapGetters: () => ({}) };
            if (name === 'element-plus') return { ElNotification: bindings[name] ?? (() => undefined) };
            if (name === './lib') return { hasAuth: () => false };
            if (name.endsWith('.vue')) return {};
            if (Object.prototype.hasOwnProperty.call(bindings, name)) {
                return name.endsWith('axios.instance') ? { __esModule: true, default: bindings[name] } : bindings[name];
            }
            throw new Error(`Unexpected import ${name}`);
        },
    });
    return exports.default;
}

test('Finalize reuses the selected directory, merges participant metadata, and downloads with credentials', async () => {
    const requests = [];
    const notifications = [];
    let pickerCalls = 0;
    const files = new Map([
        ['dataset_description.json', '{"Name":"Original dataset","DatasetDOI":"doi:example"}'],
        ['participants.json', '{"age":{"Units":"year","Description":"Age"},"site":{"Description":"Study site"}}'],
        ['participants.tsv', 'participant_id\tage\tsite\r\nsub-01\t42\tA\r\nsub-00\t30\tB\r\n'],
    ]);
    const downloads = {
        'dataset_description.json': '{"Name":"Updated dataset"}',
        'participants.json': '{"age":{"Units":"year"},"weight":{"Units":"kg"}}',
        'participants.tsv':
            'participant_id\tage\tweight\tsite\nsub-01\tn/a\t70\tC\nsub-02\t25\t63\tn/a\nsub-99\t20\t50\tn/a\n',
    };
    const directory = {
        getDirectoryHandle: async () => directory,
        getFileHandle: async (name, options) => {
            if (!options?.create && !files.has(name)) {
                throw new DOMException('Missing local file', 'NotFoundError');
            }
            return {
                getFile: async () => ({ text: async () => files.get(name) }),
                createWritable: async () => ({
                    write: async (bytes) => files.set(name, bytes),
                    close: async () => undefined,
                }),
            };
        },
    };
    const destinationTools = require('../ui/src/datasetDestination.ts');
    const definition = component(
        'Finalize.vue',
        {
            './axios.instance': { get: async () => ({ data: 'fixture-token' }) },
            './datasetDestination': destinationTools,
            'element-plus': (notification) => notifications.push(notification),
        },
        {
            window: {
                showDirectoryPicker: async (options) => {
                    assert.equal(options.mode, 'readwrite');
                    pickerCalls++;
                    return directory;
                },
            },
            fetch: async (url, options) => {
                requests.push({ url, credentials: options?.credentials });
                if (requests.length === 1) {
                    return {
                        ok: true,
                        json: async () => ['sub-01/anat/image_1.nii', 'sub-02/anat/image_2.nii'],
                    };
                }
                const file = new URL(url).pathname.split('/').pop();
                if (Object.hasOwn(downloads, file)) return { ok: true, text: async () => downloads[file] };
                return { ok: true, body: null, blob: async () => 'fixture bytes' };
            },
        }
    );
    const context = {
        config: { apihost: 'http://localhost:8082' },
        session: { _id: 'fixture-session' },
        ezbids: { datasetDescription: { Name: 'fixture-dataset' } },
        downloadDestination: await destinationTools.readDatasetDestination(directory),
        destinationMetadataApplied: true,
        writingDataset: false,
    };
    await definition.methods.writeToExistingDataset.call(context);
    assert.equal(requests.length, 6);
    assert.ok(requests.every((request) => request.credentials === 'include'));
    assert.ok(requests.every((request) => request.url.startsWith('http://localhost:8082/download/fixture-session/')));
    assert.equal(files.get('image_1.nii'), 'fixture bytes');
    assert.equal(files.get('image_2.nii'), 'fixture bytes');
    assert.deepEqual(JSON.parse(files.get('dataset_description.json')), {
        Name: 'Updated dataset',
        DatasetDOI: 'doi:example',
    });
    assert.deepEqual(JSON.parse(files.get('participants.json')), {
        age: { Units: 'year', Description: 'Age' },
        site: { Description: 'Study site' },
        weight: { Units: 'kg' },
    });
    const merged = 'participant_id\tage\tsite\tweight\nsub-01\t42\tC\t70\nsub-00\t30\tB\tn/a\nsub-02\t25\tn/a\t63\n';
    assert.equal(files.get('participants.tsv'), merged);
    assert.equal(notifications[0].title, 'Downloaded conversion');
    assert.equal(notifications[0].message, 'Updated dataset_description.json, participants.json, participants.tsv.');
    requests.length = 0;
    await definition.methods.writeToExistingDataset.call(context);
    assert.equal(files.get('participants.tsv'), merged);
    assert.equal(notifications[1].title, 'Downloaded conversion');
    assert.equal(notifications[1].message, undefined);
    assert.equal(pickerCalls, 0);

    requests.length = 0;
    downloads['dataset_description.json'] = '{"Name":"Renamed dataset"}';
    await definition.methods.writeToExistingDataset.call(context);
    assert.equal(notifications[2].message, 'Updated dataset_description.json.');

    requests.length = 0;
    let lateDestination;
    await definition.methods.writeToExistingDataset.call({
        ...context,
        downloadDestination: null,
        destinationMetadataApplied: false,
        $store: {
            commit: (mutation, value) => {
                assert.equal(mutation, 'setDownloadDestination');
                lateDestination = value;
            },
        },
    });
    assert.equal(pickerCalls, 1);
    assert.equal(lateDestination.directory, directory);
    assert.equal(files.get('participants.tsv'), merged);
});

test('Niivue receives downloaded bytes through the credential-aware client instead of fetching the URL', async () => {
    const requests = [],
        volumes = [],
        bytes = new ArrayBuffer(8);
    let viewer;
    class Niivue {
        constructor() {
            this.volumes = [];
            viewer = this;
        }
        async attachToCanvas() {
            // The viewer stub has no DOM canvas.
        }
        addVolume(volume) {
            this.volumes.push(volume);
        }
        removeVolume(volume) {
            this.volumes.splice(this.volumes.indexOf(volume), 1);
        }
        loadVolumes() {
            throw new Error('URL-based Niivue fetch omits cross-origin cookies');
        }
    }
    class NVImage {
        constructor(buffer, name) {
            volumes.push({ buffer, name });
        }
    }
    const definition = component('components/niivue.vue', {
        '@niivue/niivue': { Niivue, NVImage },
        '../axios.instance': {
            get: async (url, options) => {
                requests.push({ url, options });
                return { data: requests.length === 1 ? 'fixture-token' : bytes };
            },
        },
    });
    await definition.methods.load.call({
        config: { apihost: 'http://localhost:8082' },
        session: { _id: 'fixture-session' },
        path: 'anatomical.nii.gz',
        $refs: { canvas: {} },
        $nextTick: async () => undefined,
        open: false,
    });
    assert.equal(requests.length, 2);
    assert.equal(requests[1].options.responseType, 'arraybuffer');
    assert.equal(volumes[0].buffer, bytes);
    assert.equal(volumes[0].name, 'anatomical.nii.gz');
    assert.equal(viewer.volumes.length, 1);
});
