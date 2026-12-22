const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const ZIP64_SENTINEL_16 = 0xffff;
const ZIP64_SENTINEL_32 = 0xffffffff;
const ENCRYPTED_FLAG = 0x0001;
const EOCD_MIN_BYTES = 22;
const EOCD_MAX_SEARCH_BYTES = EOCD_MIN_BYTES + 0xffff;
const CENTRAL_HEADER_BYTES = 46;

export const WORKBOOK_ARCHIVE_LIMITS = Object.freeze({
  maxEntries: 1024,
  maxEntryUncompressedBytes: 64 * 1024 * 1024,
  maxTotalUncompressedBytes: 128 * 1024 * 1024,
});

export function inspectWorkbookArchive(buffer, limits = WORKBOOK_ARCHIVE_LIMITS) {
  if (!Buffer.isBuffer(buffer) || buffer.length < EOCD_MIN_BYTES) {
    throw new Error("SeaDex workbook is not a readable ZIP archive.");
  }

  const eocdOffset = findEndOfCentralDirectory(buffer);
  if (eocdOffset === -1) {
    throw new Error("SeaDex workbook is not a readable ZIP archive.");
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const centralDirectoryDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirectoryBytes = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (
    totalEntries === ZIP64_SENTINEL_16 ||
    centralDirectoryBytes === ZIP64_SENTINEL_32 ||
    centralDirectoryOffset === ZIP64_SENTINEL_32
  ) {
    throw new Error("SeaDex workbook uses ZIP64, which is outside the expected workbook profile.");
  }
  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== totalEntries) {
    throw new Error("SeaDex workbook is a multi-disk ZIP archive, which is not supported.");
  }
  if (totalEntries > limits.maxEntries) {
    throw new Error(
      `SeaDex workbook declares ${totalEntries} archive entries, above the ${limits.maxEntries}-entry safety limit.`,
    );
  }
  if (centralDirectoryOffset + centralDirectoryBytes > eocdOffset) {
    throw new Error("SeaDex workbook central directory extends past the archive.");
  }

  let offset = centralDirectoryOffset;
  let totalUncompressedBytes = 0;
  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + CENTRAL_HEADER_BYTES > eocdOffset || buffer.readUInt32LE(offset) !== CENTRAL_DIRECTORY_SIGNATURE) {
      throw new Error("SeaDex workbook central directory is malformed.");
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const uncompressedBytes = buffer.readUInt32LE(offset + 24);
    const nameBytes = buffer.readUInt16LE(offset + 28);
    const extraBytes = buffer.readUInt16LE(offset + 30);
    const commentBytes = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);

    if (uncompressedBytes === ZIP64_SENTINEL_32 || localHeaderOffset === ZIP64_SENTINEL_32) {
      throw new Error("SeaDex workbook uses ZIP64, which is outside the expected workbook profile.");
    }
    if ((flags & ENCRYPTED_FLAG) !== 0) {
      throw new Error("SeaDex workbook contains an encrypted archive entry.");
    }
    if (uncompressedBytes > limits.maxEntryUncompressedBytes) {
      throw new Error(
        `SeaDex workbook declares an entry of ${uncompressedBytes} uncompressed bytes, above the ${limits.maxEntryUncompressedBytes}-byte safety limit.`,
      );
    }
    totalUncompressedBytes += uncompressedBytes;
    if (totalUncompressedBytes > limits.maxTotalUncompressedBytes) {
      throw new Error(
        `SeaDex workbook declares ${totalUncompressedBytes} total uncompressed bytes, above the ${limits.maxTotalUncompressedBytes}-byte safety limit.`,
      );
    }
    offset += CENTRAL_HEADER_BYTES + nameBytes + extraBytes + commentBytes;
  }
  if (offset !== centralDirectoryOffset + centralDirectoryBytes) {
    throw new Error("SeaDex workbook central directory size does not match its entries.");
  }

  return { entries: totalEntries, totalUncompressedBytes };
}

function findEndOfCentralDirectory(buffer) {
  const searchStart = Math.max(0, buffer.length - EOCD_MAX_SEARCH_BYTES);
  for (let offset = buffer.length - EOCD_MIN_BYTES; offset >= searchStart; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== END_OF_CENTRAL_DIRECTORY_SIGNATURE) {
      continue;
    }
    const commentBytes = buffer.readUInt16LE(offset + 20);
    if (offset + EOCD_MIN_BYTES + commentBytes === buffer.length) {
      return offset;
    }
  }
  return -1;
}
