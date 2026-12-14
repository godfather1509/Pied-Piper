const MAGIC = Buffer.from('PPH1', 'ascii');

/**
 * Minimal binary min-heap keyed by node.freq (with symbol tie-breaking).
 */
class MinHeap {
    constructor() {
        this.heap = [];
    }

    size() {
        return this.heap.length;
    }

    enqueue(node) {
        this.heap.push(node);
        this.#bubbleUp(this.heap.length - 1);
    }

    dequeue() {
        if (this.heap.length === 0) return null;
        const min = this.heap[0];
        const last = this.heap.pop();
        if (this.heap.length > 0) {
            this.heap[0] = last;
            this.#sinkDown(0);
        }
        return min;
    }

    #compare(a, b) {
        if (a.freq !== b.freq) return a.freq - b.freq;
        return a.minSymbol - b.minSymbol;
    }

    #bubbleUp(index) {
        while (index > 0) {
            const parent = (index - 1) >> 1;
            if (this.#compare(this.heap[index], this.heap[parent]) >= 0) break;
            [this.heap[index], this.heap[parent]] = [this.heap[parent], this.heap[index]];
            index = parent;
        }
    }

    #sinkDown(index) {
        const length = this.heap.length;
        while (true) {
            const left = (index << 1) + 1;
            const right = left + 1;
            let smallest = index;

            if (left < length && this.#compare(this.heap[left], this.heap[smallest]) < 0) {
                smallest = left;
            }
            if (right < length && this.#compare(this.heap[right], this.heap[smallest]) < 0) {
                smallest = right;
            }
            if (smallest === index) break;

            [this.heap[index], this.heap[smallest]] = [this.heap[smallest], this.heap[index]];
            index = smallest;
        }
    }
}

/**
 * Assigns canonical Huffman codes from sorted (symbol, bitLength) entries.
 * Returns a Map<symbol, { code: bigint, length: number }>.
 */
function buildCanonicalCodes(entries) {
    const sorted = [...entries].sort((a, b) => a.length - b.length || a.symbol - b.symbol);
    const codeMap = new Map();

    let code = 0n;
    let prevLength = 0;

    for (const entry of sorted) {
        if (prevLength > 0) {
            code <<= BigInt(entry.length - prevLength);
        }
        codeMap.set(entry.symbol, { code, length: entry.length });
        code += 1n;
        prevLength = entry.length;
    }

    return codeMap;
}

/**
 * Compresses a raw byte Buffer using Canonical Huffman coding.
 * Format:
 *   [0..3]  Magic "PPH1"
 *   [4]     lastByteValidBits (1..8, or 0 for empty payload)
 *   [5..6]  symbolCount (UInt16BE, 0..256)
 *   [7..]   symbolCount * 2 bytes: (uint8 symbol, uint8 bitLength)
 *   [...]   packed bitstream (MSB-first)
 */
export function encodeBuffer(inputBuffer) {
    if (!Buffer.isBuffer(inputBuffer)) {
        throw new TypeError('encodeBuffer expects a Buffer');
    }

    if (inputBuffer.length === 0) {
        const header = Buffer.alloc(7);
        MAGIC.copy(header, 0);
        header[4] = 0;
        header.writeUInt16BE(0, 5);
        return header;
    }

    const freq = new Uint32Array(256);
    for (let i = 0; i < inputBuffer.length; i++) {
        freq[inputBuffer[i]] += 1;
    }

    const pq = new MinHeap();
    let uniqueCount = 0;
    for (let sym = 0; sym < 256; sym++) {
        if (freq[sym] > 0) {
            uniqueCount += 1;
            pq.enqueue({ symbol: sym, minSymbol: sym, freq: freq[sym], left: null, right: null });
        }
    }

    const entries = [];
    if (uniqueCount === 1) {
        const onlyNode = pq.dequeue();
        entries.push({ symbol: onlyNode.symbol, length: 1 });
    } else {
        while (pq.size() > 1) {
            const left = pq.dequeue();
            const right = pq.dequeue();
            pq.enqueue({
                symbol: -1,
                minSymbol: Math.min(left.minSymbol, right.minSymbol),
                freq: left.freq + right.freq,
                left,
                right
            });
        }

        const root = pq.dequeue();
        const collectLengths = (node, depth) => {
            if (!node.left && !node.right) {
                entries.push({ symbol: node.symbol, length: depth });
                return;
            }
            if (node.left) collectLengths(node.left, depth + 1);
            if (node.right) collectLengths(node.right, depth + 1);
        };
        collectLengths(root, 0);
    }

    entries.sort((a, b) => a.length - b.length || a.symbol - b.symbol);
    const codeMap = buildCanonicalCodes(entries);

    // Compute exact total payload bit count so we can pre-allocate the output Buffer
    let totalBits = 0;
    for (const entry of entries) {
        totalBits += freq[entry.symbol] * entry.length;
    }
    const payloadByteLength = Math.ceil(totalBits / 8);
    const lastByteValidBits = totalBits === 0 ? 0 : (totalBits % 8 === 0 ? 8 : totalBits % 8);

    const headerLength = 7 + entries.length * 2;
    const output = Buffer.alloc(headerLength + payloadByteLength);

    MAGIC.copy(output, 0);
    output[4] = lastByteValidBits;
    output.writeUInt16BE(entries.length, 5);

    let offset = 7;
    for (const entry of entries) {
        output[offset++] = entry.symbol;
        output[offset++] = entry.length;
    }

    let currentByte = 0;
    let bitsInByte = 0;

    for (let i = 0; i < inputBuffer.length; i++) {
        const { code, length } = codeMap.get(inputBuffer[i]);
        for (let bitIdx = length - 1; bitIdx >= 0; bitIdx--) {
            const bit = Number((code >> BigInt(bitIdx)) & 1n);
            currentByte = (currentByte << 1) | bit;
            bitsInByte += 1;
            if (bitsInByte === 8) {
                output[offset++] = currentByte;
                currentByte = 0;
                bitsInByte = 0;
            }
        }
    }

    if (bitsInByte > 0) {
        output[offset++] = currentByte << (8 - bitsInByte);
    }

    return output;
}

/**
 * Decompresses a Buffer produced by encodeBuffer back into the original bytes.
 */
export function decodeBuffer(encodedBuffer) {
    if (!Buffer.isBuffer(encodedBuffer)) {
        throw new TypeError('decodeBuffer expects a Buffer');
    }

    if (encodedBuffer.length < 7 || !encodedBuffer.subarray(0, 4).equals(MAGIC)) {
        throw new Error('Invalid compressed file format');
    }

    const lastByteValidBits = encodedBuffer[4];
    const symbolCount = encodedBuffer.readUInt16BE(5);

    if (symbolCount === 0) {
        return Buffer.alloc(0);
    }

    const headerLength = 7 + symbolCount * 2;
    if (encodedBuffer.length < headerLength) {
        throw new Error('Corrupted compressed file header');
    }

    if (lastByteValidBits < 1 || lastByteValidBits > 8) {
        throw new Error('Invalid padding metadata in compressed file');
    }

    const entries = [];
    let offset = 7;
    for (let i = 0; i < symbolCount; i++) {
        const symbol = encodedBuffer[offset++];
        const length = encodedBuffer[offset++];
        if (length === 0) {
            throw new Error('Invalid code length in compressed file');
        }
        entries.push({ symbol, length });
    }

    const codeMap = buildCanonicalCodes(entries);

    // Build binary decode trie for O(totalBits) decoding
    const root = { left: null, right: null, symbol: -1 };
    for (const [symbol, { code, length }] of codeMap.entries()) {
        let node = root;
        for (let bitIdx = length - 1; bitIdx >= 0; bitIdx--) {
            const bit = Number((code >> BigInt(bitIdx)) & 1n);
            if (bit === 0) {
                if (!node.left) node.left = { left: null, right: null, symbol: -1 };
                node = node.left;
            } else {
                if (!node.right) node.right = { left: null, right: null, symbol: -1 };
                node = node.right;
            }
        }
        node.symbol = symbol;
    }

    const decoded = [];
    let node = root;
    const totalBytes = encodedBuffer.length;

    for (let i = headerLength; i < totalBytes; i++) {
        const byte = encodedBuffer[i];
        const validBits = i === totalBytes - 1 ? lastByteValidBits : 8;

        for (let bitPos = 7; bitPos >= 8 - validBits; bitPos--) {
            const bit = (byte >> bitPos) & 1;
            node = bit === 0 ? node.left : node.right;
            if (!node) {
                throw new Error('Corrupted bitstream in compressed file');
            }
            if (node.symbol !== -1) {
                decoded.push(node.symbol);
                node = root;
            }
        }
    }

    if (node !== root) {
        throw new Error('Truncated bitstream in compressed file');
    }

    return Buffer.from(decoded);
}

