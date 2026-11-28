// Subtractive watercolor glazing engine using 6-band spectral Kubelka-Munk (K/S) mixing.
// Produces realistic pigment blends (e.g., transparent yellow over blue -> green,
// red over yellow -> orange, crimson over blue -> violet) instead of muddy RGB alpha blending.
(function (global) {
    // 6-band spectral reflectance basis: [Violet, Blue, Cyan-Green, Green, Yellow-Orange, Red]
    // Calibrated so all primary pairs mix subtractively:
    // Blue + Yellow -> Green, Red + Yellow -> Orange, Blue + Red -> Purple/Violet.
    const R_SPEC = [0.55, 0.02, 0.01, 0.01, 0.55, 0.98];
    const G_SPEC = [0.01, 0.02, 0.55, 0.98, 0.78, 0.01];
    const B_SPEC = [0.95, 0.98, 0.30, 0.34, 0.01, 0.04];

    // Map linear reflectance into realistic pigment bounds [R_MIN, R_MAX] before K/S
    // so deep saturated primaries (like Ultramarine + Red) don't collapse to near-black.
    const R_MIN = 0.025;
    const R_MAX = 0.985;
    const R_SPAN = R_MAX - R_MIN;

    const BANDS = 6;
    const A = [];
    for (let i = 0; i < BANDS; i++) {
        const w = R_SPEC[i] + G_SPEC[i] + B_SPEC[i];
        A.push([R_SPEC[i] / w, G_SPEC[i] / w, B_SPEC[i] / w]);
    }

    // Compute Moore-Penrose pseudoinverse pinv = (A^T A)^-1 A^T so rgb -> spec -> rgb is exact.
    const AtA = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < BANDS; i++) {
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                AtA[r][c] += A[i][r] * A[i][c];
            }
        }
    }

    function invert3x3(m) {
        const [a, b, c] = m[0];
        const [d, e, f] = m[1];
        const [g, h, i] = m[2];
        const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
        return [
            [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
            [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
            [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det]
        ];
    }

    const invAtA = invert3x3(AtA);
    const PINV = [[], [], []];
    for (let r = 0; r < 3; r++) {
        for (let i = 0; i < BANDS; i++) {
            PINV[r][i] = invAtA[r][0] * A[i][0] + invAtA[r][1] * A[i][1] + invAtA[r][2] * A[i][2];
        }
    }

    // Lookup tables for fast sRGB <-> linear conversion
    const SRGB_TO_LIN = new Float64Array(256);
    for (let i = 0; i < 256; i++) {
        const c = i / 255;
        SRGB_TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    const LIN_LUT_SIZE = 4096;
    const LIN_TO_SRGB = new Uint8Array(LIN_LUT_SIZE + 1);
    for (let i = 0; i <= LIN_LUT_SIZE; i++) {
        const c = i / LIN_LUT_SIZE;
        const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
        LIN_TO_SRGB[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
    }

    function linToSrgbFast(c) {
        if (c <= 0) return 0;
        if (c >= 1) return 255;
        return LIN_TO_SRGB[(c * LIN_LUT_SIZE + 0.5) | 0];
    }

    function rgbToKS(r, g, b, outKs) {
        const rl = SRGB_TO_LIN[r];
        const gl = SRGB_TO_LIN[g];
        const bl = SRGB_TO_LIN[b];
        for (let i = 0; i < BANDS; i++) {
            let v = rl * A[i][0] + gl * A[i][1] + bl * A[i][2];
            if (v < 0) v = 0;
            else if (v > 1) v = 1;
            const ref = R_MIN + v * R_SPAN;
            const oneMinusR = 1 - ref;
            outKs[i] = (oneMinusR * oneMinusR) / (2 * ref);
        }
        return outKs;
    }

    function mixWithPrecomputedFg(bgR, bgG, bgB, fgKs, alpha, outRgb) {
        const rl = SRGB_TO_LIN[bgR];
        const gl = SRGB_TO_LIN[bgG];
        const bl = SRGB_TO_LIN[bgB];
        const invAlpha = 1 - alpha;

        let outRL = 0;
        let outGL = 0;
        let outBL = 0;

        for (let i = 0; i < BANDS; i++) {
            let vBg = rl * A[i][0] + gl * A[i][1] + bl * A[i][2];
            if (vBg < 0) vBg = 0;
            else if (vBg > 1) vBg = 1;
            const refBg = R_MIN + vBg * R_SPAN;
            const om = 1 - refBg;
            const ksBg = (om * om) / (2 * refBg);

            const ks = invAlpha * ksBg + alpha * fgKs[i];
            const refKm = 1 + ks - Math.sqrt(ks * ks + 2 * ks);
            const refOut = (refKm - R_MIN) / R_SPAN;

            outRL += PINV[0][i] * refOut;
            outGL += PINV[1][i] * refOut;
            outBL += PINV[2][i] * refOut;
        }

        outRgb[0] = linToSrgbFast(outRL);
        outRgb[1] = linToSrgbFast(outGL);
        outRgb[2] = linToSrgbFast(outBL);
        return outRgb;
    }

    function parseCssColor(colorStr) {
        if (!colorStr || typeof colorStr !== 'string') return [0, 0, 0];
        const trimmed = colorStr.trim();
        if (trimmed[0] === '#') {
            let hex = trimmed.slice(1);
            if (hex.length === 3) {
                hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
            }
            if (hex.length === 6) {
                return [
                    parseInt(hex.slice(0, 2), 16) || 0,
                    parseInt(hex.slice(2, 4), 16) || 0,
                    parseInt(hex.slice(4, 6), 16) || 0
                ];
            }
        }
        const match = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (match) {
            return [
                Math.min(255, parseInt(match[1], 10) || 0),
                Math.min(255, parseInt(match[2], 10) || 0),
                Math.min(255, parseInt(match[3], 10) || 0)
            ];
        }
        return [0, 0, 0];
    }

    global.PigmentMix = {
        BANDS,
        rgbToKS,
        mixWithPrecomputedFg,
        parseCssColor
    };
})(window);
