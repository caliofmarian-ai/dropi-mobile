"""Report Play packaging and inspect the ELF load headers shipped in an AAB."""

import json
from pathlib import Path
import struct
import sys
import zipfile

PAGE = 16 * 1024
config = json.loads(Path(sys.argv[2]).read_text())
packaging = config.get('optimizations', {}).get('uncompressNativeLibraries', {})
print('bundle_native_page_alignment=' + packaging.get('alignment', 'unspecified'))
print('bundle_uncompress_native_libraries=' + str(packaging.get('enabled', False)).lower())
if packaging.get('enabled') and packaging.get('alignment') != 'PAGE_ALIGNMENT_16K':
    raise SystemExit('Bundle does not request 16 KB alignment for its uncompressed native libraries')

with zipfile.ZipFile(sys.argv[1]) as archive:
    libraries = [n for n in archive.namelist() if '/lib/arm64-v8a/' in n and n.endswith('.so')]
    if not libraries:
        raise SystemExit('Bundle contains no ARM64 native libraries')
    segments = 0
    for library in libraries:
        with archive.open(library) as f:
            header = f.read(64)
            if header[:6] != b'\x7fELF\x02\x01' or struct.unpack_from('<H', header, 18)[0] != 183:
                raise SystemExit(f'Expected an AArch64 ELF64 library at {library}')
            table = struct.unpack_from('<Q', header, 32)[0]
            entry_size, count = struct.unpack_from('<HH', header, 54)
            if entry_size < 56:
                raise SystemExit(f'Invalid program header in {library}')
            f.seek(table)
            load_count = 0
            for _ in range(count):
                record = f.read(entry_size)
                kind, _, offset, vaddr, _, _, _, align = struct.unpack_from('<IIQQQQQQ', record)
                if kind != 1:
                    continue
                if align < PAGE or align & (align - 1) or (vaddr - offset) % PAGE:
                    raise SystemExit(f'ARM64 load segment is incompatible with 16 KB pages in {library}')
                load_count += 1
            if not load_count:
                raise SystemExit(f'No loadable segment in {library}')
            segments += load_count
    print(f'arm64_libraries={len(libraries)}\narm64_load_segments_aligned_16k={segments}')
