import { readdirSync, readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import type { Plugin } from "vite";

/** Zip zonder compressie: genoeg voor een paar kleine tekstbestanden, zonder extra pakket. */
export function zip(files: { name: string; data: Buffer }[]): Buffer {
  const local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of files) {
    const path = Buffer.from(name);
    // versie 2.0, UTF-8-namen, geen compressie, vaste datum (1-1-2027)
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt16LE(0x0800, 2);
    head.writeUInt16LE(0x5e21, 8);
    head.writeUInt32LE(crc32(data), 10);
    head.writeUInt32LE(data.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(path.length, 22);
    local.push(Buffer.from("PK\x03\x04", "latin1"), head, path, data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), head, tail, path);
    offset += 30 + path.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

/** Zet het script uit scripting/ als afvinkkaart.zip naast de app, zodat de app Scripting het kan importeren. */
export function tickCard(): Plugin {
  return {
    name: "tick-card",
    apply: "build",
    generateBundle() {
      const files = readdirSync("scripting").sort().map((name) => ({ name, data: readFileSync(`scripting/${name}`) }));
      this.emitFile({ type: "asset", fileName: "afvinkkaart.zip", source: zip(files) });
    },
  };
}
