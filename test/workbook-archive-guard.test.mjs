import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { WORKBOOK_ARCHIVE_LIMITS, inspectWorkbookArchive } from "../scripts/lib/workbook-archive-guard.mjs";

function buildArchive(entries, { comment = Buffer.alloc(0), mutateEocd = null } = {}) {
  const centralHeaders = entries.map((entry) => {
    const name = Buffer.from(entry.name ?? "xl/workbook.xml", "utf8");
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(entry.flags ?? 0, 8);
    header.writeUInt32LE(entry.uncompressedBytes ?? 0, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(entry.localHeaderOffset ?? 0, 42);
    return Buffer.concat([header, name]);
  });
  const centralDirectory = Buffer.concat(centralHeaders);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(0, 16);
  eocd.writeUInt16LE(comment.length, 20);
  if (mutateEocd) {
    mutateEocd(eocd);
  }
  return Buffer.concat([centralDirectory, eocd, comment]);
}

test("inspectWorkbookArchive accepts a workbook ExcelJS itself produced", async () => {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("Sheet").addRow(["title"]);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

  const result = inspectWorkbookArchive(buffer);

  assert.ok(result.entries > 0);
  assert.ok(result.totalUncompressedBytes > 0);
  assert.ok(result.totalUncompressedBytes <= WORKBOOK_ARCHIVE_LIMITS.maxTotalUncompressedBytes);
});

test("inspectWorkbookArchive reports declared entry count and uncompressed total", () => {
  const archive = buildArchive([
    { name: "xl/workbook.xml", uncompressedBytes: 100 },
    { name: "xl/worksheets/sheet1.xml", uncompressedBytes: 250 },
  ]);

  assert.deepEqual(inspectWorkbookArchive(archive), { entries: 2, totalUncompressedBytes: 350 });
});

test("inspectWorkbookArchive accepts an archive comment", () => {
  const archive = buildArchive([{ uncompressedBytes: 10 }], { comment: Buffer.from("exported") });

  assert.deepEqual(inspectWorkbookArchive(archive), { entries: 1, totalUncompressedBytes: 10 });
});

test("inspectWorkbookArchive rejects non-archive input", () => {
  assert.throws(() => inspectWorkbookArchive(Buffer.from("not a zip")), /not a readable ZIP archive/u);
  assert.throws(() => inspectWorkbookArchive(Buffer.alloc(0)), /not a readable ZIP archive/u);
});

test("inspectWorkbookArchive rejects a decompression bomb by declared total size", () => {
  const entryBytes = WORKBOOK_ARCHIVE_LIMITS.maxEntryUncompressedBytes;
  const archive = buildArchive([
    { name: "a.xml", uncompressedBytes: entryBytes },
    { name: "b.xml", uncompressedBytes: entryBytes },
    { name: "c.xml", uncompressedBytes: 1 },
  ]);

  assert.throws(() => inspectWorkbookArchive(archive), /total uncompressed bytes/u);
});

test("inspectWorkbookArchive rejects a single oversized entry", () => {
  const archive = buildArchive([
    { uncompressedBytes: WORKBOOK_ARCHIVE_LIMITS.maxEntryUncompressedBytes + 1 },
  ]);

  assert.throws(() => inspectWorkbookArchive(archive), /declares an entry of/u);
});

test("inspectWorkbookArchive rejects too many entries", () => {
  const archive = buildArchive(
    Array.from({ length: WORKBOOK_ARCHIVE_LIMITS.maxEntries + 1 }, () => ({ uncompressedBytes: 0 })),
  );

  assert.throws(() => inspectWorkbookArchive(archive), /archive entries/u);
});

test("inspectWorkbookArchive rejects ZIP64 and encrypted entries", () => {
  assert.throws(
    () => inspectWorkbookArchive(buildArchive([{ uncompressedBytes: 0xffffffff }])),
    /ZIP64/u,
  );
  assert.throws(
    () => inspectWorkbookArchive(buildArchive([{ uncompressedBytes: 10, flags: 0x0001 }])),
    /encrypted/u,
  );
});

test("inspectWorkbookArchive rejects a central directory that overruns the archive", () => {
  const archive = buildArchive([{ uncompressedBytes: 10 }], {
    mutateEocd: (eocd) => eocd.writeUInt32LE(10_000, 12),
  });

  assert.throws(() => inspectWorkbookArchive(archive), /extends past the archive/u);
});

test("inspectWorkbookArchive rejects a truncated central directory entry", () => {
  const archive = buildArchive([{ name: "xl/workbook.xml", uncompressedBytes: 10 }]);
  const truncated = archive.subarray(0, archive.length - 30);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(truncated.length, 12);

  assert.throws(
    () => inspectWorkbookArchive(Buffer.concat([truncated, eocd])),
    /malformed|does not match/u,
  );
});
