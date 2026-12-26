// Packs a few files into a zip.

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Older browsers can't compress. A zip may also hold a file as it is. */
async function squeeze(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> {
  try {
    const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

export async function zip(files: { name: string; data: Uint8Array<ArrayBuffer> }[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  for (const { name, data } of files) {
    const small = await squeeze(data);
    const body = (small ?? data) as Uint8Array<ArrayBuffer>;
    const title = new TextEncoder().encode(name);
    // The same facts go in front of the file and in the index at the end.
    const facts = new DataView(new ArrayBuffer(26));
    facts.setUint16(0, 20, true); // needs version 2.0
    facts.setUint16(2, 0x0800, true); // names are UTF-8
    facts.setUint16(4, small ? 8 : 0, true);
    facts.setUint32(6, 0x00210000, true); // 1 January 1980, zip's first day
    facts.setUint32(10, crc32(data), true);
    facts.setUint32(14, body.length, true);
    facts.setUint32(18, data.length, true);
    facts.setUint16(22, title.length, true);

    const front = new Uint8Array(30 + title.length);
    front.set([0x50, 0x4b, 3, 4]);
    front.set(new Uint8Array(facts.buffer), 4);
    front.set(title, 30);
    parts.push(front, body);

    const entry = new Uint8Array(46 + title.length);
    entry.set([0x50, 0x4b, 1, 2, 20, 0]);
    entry.set(new Uint8Array(facts.buffer), 6);
    new DataView(entry.buffer).setUint32(42, at, true);
    entry.set(title, 46);
    index.push(entry);
    at += front.length + body.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, index.reduce((n, e) => n + e.length, 0), true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end.buffer]);
}
