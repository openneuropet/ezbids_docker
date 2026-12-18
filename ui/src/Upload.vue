<template>
    <div style="padding: 20px">
        <div
            v-if="
                supportsDirectoryPicker &&
                (downloadDestination || (!session?.finalize_finish_date && !destinationMetadataApplied))
            "
            style="margin-bottom: 16px"
        >
            <el-button
                data-testid="choose-bids-destination"
                :loading="readingDestination"
                :disabled="destinationMetadataApplied || !!session?.finalize_finish_date"
                style="max-width: 100%; min-height: 40px; height: auto; white-space: normal; overflow-wrap: anywhere"
                @click="chooseDownloadDestination"
            >
                {{
                    downloadDestination
                        ? `Download Destination: ${downloadDestination.directory.name}`
                        : 'Choose BIDS download destination'
                }}
            </el-button>
            <p v-if="!downloadDestination">
                Choose an existing BIDS folder to reuse its dataset description and participant metadata.
            </p>
        </div>
        <div v-if="!session">
            <p>
                Welcome to <b><span style="letter-spacing: -2px; opacity: 0.5">ez</span>BIDS</b> - an online imaging
                data to BIDS conversion / organizing tool.
            </p>

            <div v-if="!starting">
                <div
                    class="select-area"
                    :class="{ 'select-area--dragging': isDragging }"
                    @dragenter.prevent="onDragEnter"
                    @dragover.prevent
                    @dragleave.prevent="onDragLeave"
                    @drop.prevent="onDrop"
                >
                    <div class="select-area-backdrop">
                        <b><span style="letter-spacing: -4vh">ez</span>BIDS</b>
                    </div>
                    <div>
                        <b>
                            {{
                                isDragging
                                    ? 'Drop the data here'
                                    : 'Select or drop a folder containing DICOM (or dcm2niix) data'
                            }}
                        </b>
                        <br />
                        <br />
                        <el-button type="primary" size="large" @click="selectDirectory"> Select Directory </el-button>
                        <input
                            ref="directoryInput"
                            data-testid="upload-directory"
                            class="directory-input"
                            type="file"
                            directory
                            webkitdirectory
                            multiple
                            @change="onDirectoryInput"
                        />
                        <br />
                        <br />
                        <small style="opacity: 0.7">
                            All modern browsers are supported. Chrome or Edge is recommended for faster large uploads.
                        </small>
                    </div>
                </div>

                <div class="Info">
                    <h2>Information</h2>
                    <ul style="line-height: 200%">
                        <li>
                            If you are new to ezBIDS, please view our
                            <a href="https://brainlife.io/docs/tutorial/ezBIDS/" target="_blank"
                                ><b>ezBIDS tutorial</b></a
                            >
                            and
                            <a href="https://brainlife.io/docs/using_ezBIDS/" target="_blank"
                                ><b>user documentation</b></a
                            >.
                        </li>
                        <li>
                            If uploading anonymized data, please organize subject data into <i>sub-</i>formatted folder
                            names (e.g. <b>sub-01</b>). If you have multi-session data, place in <i>ses-</i>formatted
                            folders (e.g. <b>ses-A</b>) within the subject folders.
                        </li>
                        <li>See below for a brief ezBIDS tutorial video.</li>
                    </ul>
                    <iframe
                        width="640"
                        height="360"
                        src="https://www.youtube.com/embed/L8rWA8qgnpo"
                        title="YouTube video player"
                        frameborder="0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowfullscreen
                    />
                </div>
                <br />
                <br />
                <br />
            </div>

            <div v-if="starting">
                <h3>Initializing ...</h3>
            </div>
        </div>

        <div v-if="session">
            <div v-if="session.status == 'created'">
                <h3>
                    Uploading
                    <font-awesome-icon icon="spinner" pulse />
                </h3>
                <small>Please do not close or refresh this page until all files are uploaded.</small>
                <div v-if="failedFiles.length > 0">
                    <el-alert type="error">
                        Permanently failed to upload some files, please email anthony.galassi@nih.gov for assistance or
                        create an issue at https://github.com/openneuropet/ezbids_docker
                    </el-alert>
                    <pre v-for="(entry, idx) in failedFiles" :key="idx" type="info" style="font-size: 80%"
                        >{{ entry.path }}{{ entry.error ? ': ' + entry.error : '' }}</pre
                    >
                </div>

                <p>
                    <small>Uploaded {{ formatNumber(uploadedSize / (1024 * 1024)) }} MB</small>
                    <small> | {{ totalFiles }} Files </small>
                    <small> ({{ uploadedCount }} uploaded) </small>
                    <el-progress status="success" :text-inside="true" :stroke-width="24" :percentage="uploadProgress" />
                </p>
                <div v-for="(batch, idx) in batches" :key="idx">
                    <div v-if="batch.status != 'done'" class="batch-stat">
                        <b style="text-transform: uppercase">{{ batch.status }}</b>
                        batch {{ (idx + 1).toString() }}. {{ batch.entries.length }} files
                        <span> ({{ formatNumber(batch.size / (1024 * 1024)) }} MB) </span>
                        <div style="height: 20px">
                            <el-progress
                                v-if="batch.evt.total"
                                :status="batchStatus(batch)"
                                :text-inside="true"
                                :stroke-width="15"
                                :percentage="parseFloat(((batch.evt.loaded / batch.evt.total) * 100).toFixed(1))"
                            />
                        </div>
                    </div>
                </div>
            </div>

            <div v-if="['preprocessing', 'uploaded'].includes(session.status)">
                <h3 v-if="session.dicomDone === undefined">
                    Inflating
                    <font-awesome-icon icon="spinner" pulse />
                </h3>
                <div v-else-if="session.dicomDone < session.dicomCount">
                    <h3>
                        Converting DICOMS to NIfTI
                        <font-awesome-icon icon="spinner" pulse />
                    </h3>
                    <el-progress
                        status="success"
                        :text-inside="true"
                        :stroke-width="24"
                        :percentage="parseFloat(((session.dicomDone * 100) / session.dicomCount).toFixed(1))"
                    />
                    <br />
                </div>
                <h3 v-else>
                    Analyzing
                    <font-awesome-icon icon="spinner" pulse />
                </h3>
                <pre class="status">{{ session.status_msg }}</pre>
                <small
                    >* Depending on the size of your dataset, this process might take several hours. You can shutdown
                    your computer while we process your data (please bookmark the URL for this page to come back to
                    it)</small
                >
            </div>

            <div v-if="session.status == 'failed'">
                <el-alert type="error">
                    ezBIDS failed.. Please check the Debug logs and contact anthony.galassi@nih.gov or create an issue
                    at https://github.com/openneuropet/ezbids_docker
                </el-alert>
                <br />
                <pre class="status">{{ session.status_msg }}</pre>
            </div>

            <div v-if="session.pre_finish_date">
                <div v-if="ezbids.notLoaded">
                    <h3>
                        Loading analysis results
                        <font-awesome-icon icon="spinner" pulse />
                    </h3>
                </div>

                <div v-if="!ezbids.notLoaded && ezbids.objects.length">
                    <h2 data-testid="upload-analysis-complete">Analysis complete!</h2>
                    <AnalysisErrors />
                    <h3>
                        Object List <small>({{ ezbids.objects.length }})</small>
                    </h3>
                    <p>
                        <small
                            >We have identified the following files (objects) that can be organized into BIDS
                            structure.</small
                        >
                    </p>
                    <div v-for="(object, idx) in ezbids.objects" :key="idx" style="padding-bottom: 2px">
                        <p style="margin: 0">
                            <el-link @click="toggleObject(idx)">
                                <small>
                                    <el-tag size="mini" type="info">{{ idx }}</el-tag>
                                    {{ itemPath(object.items) }}
                                </small>
                            </el-link>
                        </p>
                        <pre v-if="opened.includes(idx)" class="status">{{ object }}</pre>
                    </div>
                </div>
                <div v-if="!ezbids.notLoaded && !ezbids.objects.length">
                    <el-alert type="error">
                        We couldn't find any objects. Please upload data that contains at least 1 object. Contact
                        anthony.galassi@nih.gov or https://github.com/openneuropet/ezbids_docker/issues for support
                    </el-alert>
                </div>
            </div>

            <br />
            <el-collapse>
                <el-collapse-item title="Debug (Download)">
                    <ul style="list-style: none; padding-left: 0">
                        <el-button
                            style="width: 168px"
                            type="warning"
                            size="mini"
                            @click="downloadFile('preprocess.log')"
                        >
                            preprocess.log
                        </el-button>
                        <el-button type="warning" size="mini" @click="downloadFile('preprocess.err')">
                            preprocess.err
                        </el-button>
                        <el-button type="warning" size="mini" @click="downloadFile('dcm2niix_error')">
                            dcm2niix_error
                        </el-button>
                        <el-button type="warning" size="mini" @click="downloadFile('pet2bids_error')">
                            pet2bids_error
                        </el-button>
                        <el-button type="warning" size="mini" @click="downloadFile('list')"> data list </el-button>
                        <el-button type="warning" size="mini" @click="downloadFile('ezBIDS_core.json')">
                            ezBIDS_core.json
                        </el-button>
                    </ul>

                    <el-button type="info" style="width: 168px" size="mini" @click="dump"> Dump state </el-button>
                    <br />
                </el-collapse-item>
            </el-collapse>
            <br />
            <br />
            <br />
        </div>
    </div>
</template>

<script>
import { defineComponent, markRaw } from 'vue';
import { mapState } from 'vuex';
import { formatNumber } from './filters';
import axios from './axios.instance';
import { ElNotification } from 'element-plus';
import { readDatasetDestination } from './datasetDestination';

export default defineComponent({
    components: {
        AnalysisErrors: () => import('./components/analysisErrors.vue'),
    },
    data() {
        return {
            starting: false,
            readingDestination: false,
            isDragging: false,
            dragDepth: 0,

            // File System Access API - stores { handle, path, retries }
            pendingFiles: new Set(),
            failedFiles: [],
            uploadedCount: 0,
            totalFiles: 0,
            uploadedSize: 0, // calculated lazily as batches complete

            batches: [], // { entries, evt, status, size }
            preparingBatches: 0,

            opened: [],
            doneUploading: false,

            activeLogs: [],
            list: '',
        };
    },

    computed: {
        ...mapState(['session', 'config', 'ezbids', 'downloadDestination', 'destinationMetadataApplied']),

        supportsDirectoryPicker() {
            return typeof window.showDirectoryPicker === 'function';
        },

        uploadProgress() {
            if (this.totalFiles === 0) return 0;
            return parseFloat(((this.uploadedCount / this.totalFiles) * 100).toFixed(1));
        },
    },

    methods: {
        async chooseDownloadDestination() {
            this.readingDestination = true;
            try {
                const directory = await window.showDirectoryPicker({ id: 'bids-destination', mode: 'readwrite' });
                const destination = await readDatasetDestination(directory);
                this.$store.commit('setDownloadDestination', markRaw(destination));
            } catch (error) {
                if (error?.name !== 'AbortError') {
                    ElNotification({
                        type: 'error',
                        message: error?.message || 'Could not read the BIDS destination.',
                    });
                }
            } finally {
                this.readingDestination = false;
            }
        },

        async downloadFile(fileName) {
            if (!fileName) return;
            try {
                const res = await axios.get(`${this.config.apihost}/download/${this.session._id}/token`);
                const shortLivedJWT = res.data;

                window.location.href = `${this.config.apihost}/download/${this.session._id}/${fileName}?token=${shortLivedJWT}`;
            } catch (e) {
                console.error(e);
                ElNotification({
                    message: 'there was an error downloading the file',
                    type: 'error',
                });
            }
        },

        formatNumber,

        toggleObject(idx) {
            let pos = this.opened.indexOf(idx);
            if (~pos) this.opened.splice(pos, 1);
            else this.opened.push(idx);
        },

        batchStatus(batch) {
            switch (batch.status) {
                case 'done':
                    return 'success';
                case 'failed':
                    return 'exception';
                default:
                    return null;
            }
        },

        onDragEnter(event) {
            if (!event.dataTransfer.types.includes('Files')) return;

            this.dragDepth++;
            this.isDragging = true;
        },

        onDragLeave() {
            this.dragDepth = Math.max(0, this.dragDepth - 1);

            if (this.dragDepth === 0) {
                this.isDragging = false;
            }
        },

        resetUploadState() {
            this.pendingFiles = new Set();
            this.failedFiles = [];
            this.uploadedCount = 0;
            this.uploadedSize = 0;
            this.batches = [];
            this.totalFiles = 0;
        },

        async onDrop(event) {
            this.dragDepth = 0;
            this.isDragging = false;

            if (this.starting) return;

            const items = Array.from(event.dataTransfer.items).filter((item) => item.kind === 'file');
            const droppedFiles = Array.from(event.dataTransfer.files || []);

            if (items.length === 0 && droppedFiles.length === 0) {
                ElNotification({
                    message: 'The dropped files or folder cannot be read by this browser.',
                    type: 'warning',
                });
                return;
            }

            // Chromium only grants access to dropped data during this callback.
            // Prefer FileSystemHandles for lazy direct access, but capture legacy
            // entries too so a failed handle request still has a usable fallback.
            const supportsHandles = items.every((item) => typeof item.getAsFileSystemHandle === 'function');
            const handlePromises = supportsHandles ? items.map((item) => item.getAsFileSystemHandle()) : null;
            const entries = items
                .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
                .filter(Boolean);

            if (!handlePromises && entries.length === 0 && droppedFiles.length === 0) {
                ElNotification({
                    message: 'The dropped files or folder cannot be read by this browser.',
                    type: 'warning',
                });
                return;
            }

            this.starting = true;
            this.resetUploadState();

            try {
                let collectedHandles = false;

                if (handlePromises) {
                    try {
                        const handles = await Promise.all(handlePromises);

                        if (handles.every(Boolean)) {
                            for (const handle of handles) {
                                if (handle.kind === 'file') {
                                    this.pendingFiles.add({ handle, path: handle.name, retries: 0 });
                                } else if (handle.kind === 'directory') {
                                    await this.collectHandles(handle, handle.name);
                                }
                            }
                            collectedHandles = true;
                        }
                    } catch (err) {
                        console.warn('FileSystemHandle access failed; using entry fallback.', err);
                    }
                }

                if (!collectedHandles) {
                    if (entries.length > 0) {
                        await this.collectDroppedEntries(entries);
                    } else {
                        this.collectFiles(droppedFiles);
                    }
                }

                this.totalFiles = this.pendingFiles.size;

                if (this.totalFiles === 0) {
                    this.starting = false;
                    ElNotification({
                        message: 'No files were found in the dropped data.',
                        type: 'warning',
                    });
                    return;
                }

                console.log(`Collected ${this.totalFiles} files for upload`);
                await this.startUpload();
            } catch (err) {
                this.starting = false;
                console.error(err);
                ElNotification({
                    message: 'The dropped files or folder could not be read.',
                    type: 'error',
                });
            }
        },

        async selectDirectory() {
            if (typeof window.showDirectoryPicker !== 'function') {
                this.$refs.directoryInput.value = '';
                this.$refs.directoryInput.click();
                return;
            }

            try {
                const dirHandle = await window.showDirectoryPicker({ id: 'imaging-source' });
                this.starting = true;
                this.resetUploadState();
                await this.collectHandles(dirHandle, dirHandle.name);
                // Set totalFiles after collection completes to ensure accurate count
                this.totalFiles = this.pendingFiles.size;
                console.log(`Collected ${this.totalFiles} files for upload`);
                await this.startUpload();
            } catch (err) {
                this.starting = false;
                if (err.name !== 'AbortError') console.error(err);
            }
        },

        async onDirectoryInput(event) {
            const files = Array.from(event.target.files || []);

            if (files.length === 0 || this.starting) return;

            this.starting = true;
            this.resetUploadState();
            this.collectFiles(files);
            this.totalFiles = this.pendingFiles.size;
            console.log(`Collected ${this.totalFiles} files for upload`);
            await this.startUpload();
        },

        collectFiles(files) {
            for (const file of files) {
                const path = file.webkitRelativePath || file.name;
                const handle = { getFile: async () => file };
                this.pendingFiles.add({ handle, path, retries: 0 });
            }
        },

        async collectHandles(dirHandle, basePath) {
            for await (const entry of dirHandle.values()) {
                const path = `${basePath}/${entry.name}`;
                if (entry.kind === 'file') {
                    this.pendingFiles.add({ handle: entry, path, retries: 0 });
                } else if (entry.kind === 'directory') {
                    await this.collectHandles(entry, path);
                }
            }
        },

        async collectDroppedEntries(entries) {
            const readEntries = (directoryReader) =>
                new Promise((resolve, reject) => directoryReader.readEntries(resolve, reject));
            const queue = [...entries];

            while (queue.length > 0) {
                const entry = queue.shift();

                if (entry.isFile) {
                    const path = entry.fullPath.replace(/^\/+/, '') || entry.name;
                    const handle = {
                        getFile: () => new Promise((resolve, reject) => entry.file(resolve, reject)),
                    };
                    this.pendingFiles.add({ handle, path, retries: 0 });
                } else if (entry.isDirectory) {
                    const directoryReader = entry.createReader();
                    let children = await readEntries(directoryReader);

                    // FileSystemDirectoryReader returns entries in batches,
                    // often at most 100, so continue until the reader is empty.
                    while (children.length > 0) {
                        queue.push(...children);
                        children = await readEntries(directoryReader);
                    }
                }
            }
        },

        async startUpload() {
            this.starting = false;
            this.doneUploading = false;

            // Create new session
            const res = await axios.post(`${this.config.apihost}/session`, {
                headers: { 'Content-Type': 'application/json' },
            });
            this.$store.commit('setSession', await res.data);
            this.processFiles();
        },

        async processFiles() {
            // Reserve a slot before reading files: completion callbacks and
            // scheduled callbacks can otherwise prepare extra batches together.
            const activeBatches = this.batches.filter((batch) => batch.status === 'uploading').length;
            if (activeBatches + this.preparingBatches >= 4) return;
            this.preparingBatches++;

            // Build a batch from pending files (lazy file access)
            const data = new FormData();
            const batchEntries = [];
            let batchSize = 0;

            try {
                for (const entry of this.pendingFiles) {
                    if (batchEntries.length >= 500) break;
                    if (entry.uploading) continue;
                    if (entry.retries > 5) {
                        this.pendingFiles.delete(entry);
                        this.failedFiles.push(entry);
                        continue;
                    }

                    // Mark as uploading BEFORE any async operation to prevent race condition
                    entry.uploading = true;

                    // Get the actual File object only now (lazy access)
                    let file;
                    try {
                        file = await entry.handle.getFile();
                    } catch (error) {
                        entry.uploading = false;
                        entry.error = error.message || error.name || 'Unable to read file';
                        this.pendingFiles.delete(entry);
                        this.failedFiles.push(entry);
                        continue;
                    }
                    entry.file = file; // Store for retry if needed

                    // Limit batch size - if exceeded, release entry for next batch
                    if (batchEntries.length > 0 && batchSize + file.size > 1024 * 1024 * 300) {
                        entry.uploading = false;
                        break;
                    }

                    batchSize += file.size;
                    batchEntries.push(entry);
                    data.append('files', file);
                    data.append('paths', entry.path);
                    data.append('mtimes', file.lastModified);
                }
            } finally {
                this.preparingBatches--;
            }

            if (batchEntries.length === 0) {
                return;
            }

            const batch = { entries: batchEntries, evt: {}, status: 'uploading', size: batchSize };
            this.batches.push(batch);

            const doSend = () => {
                axios
                    .post(this.config.apihost + '/upload-multi/' + this.session._id, data, {
                        onUploadProgress: (evt) => {
                            batch.evt = evt;
                        },
                    })
                    .then((res) => {
                        if (res.data === 'ok') {
                            batch.status = 'done';
                            // Remove successfully uploaded entries from Set
                            for (const entry of batchEntries) {
                                this.pendingFiles.delete(entry);
                                this.uploadedCount++;
                                this.uploadedSize += entry.file.size;
                                // Keep paths for the summary, but release browser
                                // file snapshots and handles after each batch.
                                delete entry.file;
                                delete entry.handle;
                            }

                            if (this.pendingFiles.size === 0) {
                                this.done();
                            } else {
                                this.processFiles();
                            }
                        } else {
                            throw new Error('The server did not confirm the upload');
                        }
                    })
                    .catch((err) => {
                        batch.status = 'failed';
                        // Mark for retry
                        for (const entry of batchEntries) {
                            entry.retries++;
                            entry.uploading = false;
                            entry.error = err.response?.data?.message || err.message || 'Upload failed';
                        }
                        setTimeout(() => this.processFiles(), 1000 * 13);
                    });

                // Start more batches if under limit
                const uploadingBatches = this.batches.filter((b) => b.status === 'uploading');
                if (uploadingBatches.length < 4) {
                    setTimeout(() => this.processFiles(), 1000 * 3);
                }
            };

            doSend();
        },

        async done() {
            if (this.doneUploading || this.failedFiles.length > 0) return;
            this.doneUploading = true;

            // Mark the session as uploaded
            await axios.patch(`${this.config.apihost}/session/uploaded/${this.session._id}`, {
                headers: { 'Content-Type': 'application/json' },
            });

            // Construct dataset description from first uploaded path
            if (this.batches.length > 0 && this.batches[0].entries.length > 0) {
                const firstPath = this.batches[0].entries[0].path;
                const tokens = firstPath.split('/');
                const desc = tokens[0];
                this.$store.state.ezbids.datasetDescription.Name = desc;
            }
        },

        isValid(cb) {
            if (this.readingDestination) return cb('Wait for the download destination to finish loading.');
            this.$store.commit('applyDownloadDestination');
            return cb();
        },

        dump() {
            var element = document.createElement('a');
            element.setAttribute(
                'href',
                'data:text/plain;charset=utf-8,' + encodeURIComponent(JSON.stringify(this.ezbids, null, 4))
            );
            element.setAttribute('download', 'root.json');
            element.style.display = 'none';
            document.body.appendChild(element);
            element.click();
            document.body.removeChild(element);
        },

        itemPath(items) {
            let str = '';
            items.forEach((item) => {
                if (str === '') str = item.path;
                else {
                    //for subsequent path, skip the parts that's same
                    const strtokens = str.split('.');
                    const pathtokens = item.path.split('.');
                    str += ' / ';
                    for (let i = 0; i < pathtokens.length; ++i) {
                        if (pathtokens[i] === strtokens[i]) continue;
                        else str += '.' + pathtokens[i];
                    }
                }
            });
            return str;
        },
    },
});
</script>

<style lang="scss" scoped>
.select-area {
    z-index: 0;
    background-color: #0002;
    color: #999;
    padding: 25px;
    padding-top: 100px;
    border-radius: 5px;
    height: 300px;
    box-sizing: border-box;
    font-size: 125%;
    position: relative;
    overflow: hidden;
    text-align: center;
    transition:
        background-color 150ms ease,
        box-shadow 150ms ease,
        transform 150ms ease;
}
.select-area--dragging {
    background-color: rgba(64, 158, 255, 0.18);
    box-shadow: inset 0 0 0 3px #409eff;
    transform: scale(1.01);
}
.directory-input {
    display: none;
}
.select-area-backdrop {
    position: absolute;
    font-size: 25vh;
    opacity: 0.1;
    top: 0;
    left: 0;
    right: 0;
    z-index: -1;
    padding: 30px 0;
    filter: blur(0.5vh);
}
.batch-stat {
    font-family: monospace;
    font-size: 90%;
}

pre.status {
    background-color: #666;
    color: white;
    height: 300px;
    overflow: auto;
    padding: 10px;
    margin-top: 0;
    margin-bottom: 5px;
    border-radius: 5px;
}
</style>
