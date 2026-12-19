export const gardenDocumentKeys: Set<string>;
export function splitGardenDocument(key: string, value: object, force?: boolean): object[];
export function joinGardenDocument(values: object[]): object | null;
export function isPartitionedGardenDocument(values: object[]): boolean;
