type JsonObject = Record<string, unknown>;
type ParticipantRow = Record<string, string>;

export interface ParticipantTable {
    columns: string[];
    rows: Map<string, ParticipantRow>;
}

export interface DatasetDestination {
    directory: FileSystemDirectoryHandle;
    description?: JsonObject;
    columns: Record<string, JsonObject>;
    participants: ParticipantTable;
}

export function parseParticipantTable(text: string | undefined): ParticipantTable {
    const rows = new Map<string, ParticipantRow>();
    if (text === undefined) return { columns: [], rows };

    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const [idColumn, ...columns] = lines.shift()!.split('\t');
    if (
        idColumn !== 'participant_id' ||
        new Set(columns).size !== columns.length ||
        columns.some((column) => !column || column === idColumn || column in Object.prototype)
    ) {
        throw new Error('participants.tsv must start with participant_id and have unique column names.');
    }
    for (const line of lines) {
        if (!line) continue;
        const [id, ...values] = line.split('\t');
        if (!/^sub-[a-z0-9]+$/i.test(id) || values.length !== columns.length || rows.has(id)) {
            throw new Error('participants.tsv has an invalid or duplicate participant row.');
        }
        rows.set(id, Object.fromEntries(columns.map((column, i) => [column, values[i]])));
    }
    return { columns, rows };
}

export function mergeParticipantTables(existing: ParticipantTable, converted: ParticipantTable): string {
    const columns = [...new Set([...existing.columns, ...converted.columns])];
    const ids = new Set([...existing.rows.keys(), ...converted.rows.keys()]);
    const lines = [['participant_id', ...columns].join('\t')];
    for (const id of ids) {
        const previous = existing.rows.get(id);
        const incoming = converted.rows.get(id);
        const values = columns.map((column) => {
            const value = incoming?.[column];
            return value && value !== 'n/a' ? value : previous?.[column] || 'n/a';
        });
        lines.push([id, ...values].join('\t'));
    }
    return lines.join('\n') + '\n';
}

export function parseMetadataObject(text: string | undefined, fileName: string): JsonObject | undefined {
    if (text === undefined) return undefined;
    try {
        const value = JSON.parse(text.replace(/^\uFEFF/, ''));
        if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {
        // Include the file name in the error shown in the wizard.
    }
    throw new Error(`${fileName} must contain a JSON object.`);
}

export function parseParticipantColumns(text: string | undefined): Record<string, JsonObject> {
    const value = parseMetadataObject(text, 'participants.json');
    for (const [column, metadata] of Object.entries(value ?? {})) {
        if (
            !column ||
            column in Object.prototype ||
            !metadata ||
            typeof metadata !== 'object' ||
            Array.isArray(metadata)
        ) {
            throw new Error('participants.json must map participant columns to JSON objects.');
        }
    }
    return (value ?? {}) as Record<string, JsonObject>;
}

export async function readDatasetDestination(directory: FileSystemDirectoryHandle): Promise<DatasetDestination> {
    async function read(fileName: string) {
        try {
            const handle = await directory.getFileHandle(fileName);
            return await (await handle.getFile()).text();
        } catch (error) {
            if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
            return undefined;
        }
    }

    const [description, columns, participants] = await Promise.all([
        read('dataset_description.json'),
        read('participants.json'),
        read('participants.tsv'),
    ]);
    return {
        directory,
        description: parseMetadataObject(description, 'dataset_description.json'),
        columns: parseParticipantColumns(columns),
        participants: parseParticipantTable(participants),
    };
}
