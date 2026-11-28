document.addEventListener('DOMContentLoaded', () => {
    const board = new CanvasBoard('composition-canvas');
    board.init();

    // -- UI Elements --
    const btnAnalyze = document.getElementById('btn-analyze');
    const btnOptimize = document.getElementById('btn-optimize');
    const btnExportPdf = document.getElementById('btn-export-pdf');
    const btnReset = document.getElementById('btn-reset');

    const shapeColorInput = document.getElementById('shape-color');
    const shapeColorSwatch = document.getElementById('shape-color-swatch');
    const cpSvBox = document.getElementById('cp-sv-box');
    const cpSvCursor = document.getElementById('cp-sv-cursor');
    const cpHueSlider = document.getElementById('cp-hue-slider');
    const cpR = document.getElementById('cp-r');
    const cpG = document.getElementById('cp-g');
    const cpB = document.getElementById('cp-b');
    const watercolorSelect = document.getElementById('watercolor-select');
    const watercolorMeta = document.getElementById('watercolor-meta');
    const shapeTransparencyInput = document.getElementById('shape-transparency');
    const shapeTransparencyVal = document.getElementById('shape-transparency-val');

    const bgColorInput = document.getElementById('bg-color');
    const gridHueInput = document.getElementById('grid-hue');
    const gridOpacityInput = document.getElementById('grid-opacity');
    const gridOpacityVal = document.getElementById('grid-opacity-val');

    const shapeButtons = document.querySelectorAll('[data-shape]');
    const ratioButtons = document.querySelectorAll('[data-ratio]');
    
    const orientationControls = document.getElementById('orientation-controls');
    const btnOrientation = document.getElementById('btn-orientation');
    
    const spiralControls = document.getElementById('spiral-controls');
    const btnRotateSpiral = document.getElementById('btn-rotate-spiral');
    const btnFlipSpiral = document.getElementById('btn-flip-spiral');

    const scorePanel = document.getElementById('score-panel');
    const scoreValue = document.getElementById('score-value');

    const historyFeed = document.getElementById('history-feed');

    let sessionHistory = [];
    let isLandscape = false;
    let flipSpiral = 0;
    let isFlippedH = false;
    let currentRatio = '1:1';
    let wasOptimized = false;

    // -- Event Listeners --

    // -- Custom Color Picker, Transparency & Watercolors --
    let watercolorPaints = [];
    let currentTransparency = 0; // 0 = opaque, 100 = fully transparent
    let currentHsv = { h: 221, s: 0.8425, v: 0.9216 }; // #2563eb

    function clamp(num, min, max) {
        return Math.min(max, Math.max(min, num));
    }

    function rgbToHex(r, g, b) {
        return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
    }

    function hexToRgb(hex) {
        if (typeof hex !== 'string') return null;
        const clean = hex.trim().replace(/^#/, '');
        if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
        return {
            r: parseInt(clean.slice(0, 2), 16),
            g: parseInt(clean.slice(2, 4), 16),
            b: parseInt(clean.slice(4, 6), 16)
        };
    }

    function rgbToHsv(r, g, b) {
        const rn = r / 255;
        const gn = g / 255;
        const bn = b / 255;
        const max = Math.max(rn, gn, bn);
        const min = Math.min(rn, gn, bn);
        const d = max - min;
        let h = 0;
        const s = max === 0 ? 0 : d / max;
        const v = max;

        if (d !== 0) {
            if (max === rn) h = ((gn - bn) / d) % 6;
            else if (max === gn) h = (bn - rn) / d + 2;
            else h = (rn - gn) / d + 4;
            h *= 60;
            if (h < 0) h += 360;
        }
        return { h, s, v };
    }

    function hsvToRgb(h, s, v) {
        const c = v * s;
        const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
        const m = v - c;
        let r1 = 0, g1 = 0, b1 = 0;
        if (h < 60) { r1 = c; g1 = x; }
        else if (h < 120) { r1 = x; g1 = c; }
        else if (h < 180) { g1 = c; b1 = x; }
        else if (h < 240) { g1 = x; b1 = c; }
        else if (h < 300) { r1 = x; b1 = c; }
        else { r1 = c; b1 = x; }
        return {
            r: Math.round((r1 + m) * 255),
            g: Math.round((g1 + m) * 255),
            b: Math.round((b1 + m) * 255)
        };
    }

    function getCurrentOpacity() {
        return Number((1 - currentTransparency / 100).toFixed(2));
    }

    function syncWatercolorSelection(hex) {
        const normalized = hex.toLowerCase();
        const matchIdx = watercolorPaints.findIndex(p => (p.hex || '').toLowerCase() === normalized);
        if (matchIdx !== -1) {
            const paint = watercolorPaints[matchIdx];
            watercolorSelect.value = String(matchIdx);
            watercolorMeta.textContent = `${paint.pigment} · ${paint.opacity}`;
            watercolorMeta.classList.remove('hidden');
        } else {
            watercolorSelect.value = '';
            watercolorMeta.textContent = '';
            watercolorMeta.classList.add('hidden');
        }
    }

    function syncColorUI({ updateCanvas = true, skipRgbInputs = false, skipWatercolorMatch = false } = {}) {
        const { r, g, b } = hsvToRgb(currentHsv.h, currentHsv.s, currentHsv.v);
        const hex = rgbToHex(r, g, b);
        const opacity = getCurrentOpacity();

        shapeColorInput.value = hex;
        shapeColorSwatch.style.backgroundColor = hex;
        shapeColorSwatch.style.opacity = opacity;

        cpSvBox.style.backgroundColor = `hsl(${Math.round(currentHsv.h)}, 100%, 50%)`;
        cpSvCursor.style.left = `${(currentHsv.s * 100).toFixed(2)}%`;
        cpSvCursor.style.top = `${((1 - currentHsv.v) * 100).toFixed(2)}%`;
        cpHueSlider.value = Math.round(currentHsv.h);

        if (!skipRgbInputs) {
            cpR.value = r;
            cpG.value = g;
            cpB.value = b;
        }

        if (!skipWatercolorMatch) {
            syncWatercolorSelection(hex);
        }

        if (updateCanvas) {
            board.updateSelectedShapeStyle({ color: hex, opacity });
        }
    }

    function populateWatercolorDropdown(paints) {
        watercolorPaints = Array.isArray(paints) ? paints : [];
        watercolorSelect.innerHTML = '<option value="">-- Select Watercolor --</option>';
        watercolorPaints.forEach((paint, idx) => {
            const option = document.createElement('option');
            option.value = String(idx);
            option.textContent = `${paint.name} (${paint.pigment})`;
            watercolorSelect.appendChild(option);
        });
        syncWatercolorSelection(shapeColorInput.value);
    }

    async function loadWatercolors() {
        try {
            const response = await fetch('paints_data.json');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            populateWatercolorDropdown(data);
        } catch (_err) {
            populateWatercolorDropdown(window.WATERCOLOR_PAINTS || []);
        }
    }

    function updateSvFromPointer(e) {
        const rect = cpSvBox.getBoundingClientRect();
        const s = clamp((e.clientX - rect.left) / rect.width, 0, 1);
        const v = clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1);
        currentHsv.s = s;
        currentHsv.v = v;
        syncColorUI();
    }

    let isDraggingSv = false;
    cpSvBox.addEventListener('pointerdown', (e) => {
        isDraggingSv = true;
        cpSvBox.setPointerCapture(e.pointerId);
        updateSvFromPointer(e);
    });
    cpSvBox.addEventListener('pointermove', (e) => {
        if (!isDraggingSv) return;
        updateSvFromPointer(e);
    });
    cpSvBox.addEventListener('pointerup', (e) => {
        isDraggingSv = false;
        if (cpSvBox.hasPointerCapture(e.pointerId)) {
            cpSvBox.releasePointerCapture(e.pointerId);
        }
    });

    cpHueSlider.addEventListener('input', (e) => {
        currentHsv.h = clamp(parseFloat(e.target.value) || 0, 0, 360);
        syncColorUI();
    });

    [cpR, cpG, cpB].forEach(input => {
        input.addEventListener('input', () => {
            const r = clamp(parseInt(cpR.value, 10) || 0, 0, 255);
            const g = clamp(parseInt(cpG.value, 10) || 0, 0, 255);
            const b = clamp(parseInt(cpB.value, 10) || 0, 0, 255);
            const prevH = currentHsv.h;
            const hsv = rgbToHsv(r, g, b);
            currentHsv = { h: hsv.s === 0 ? prevH : hsv.h, s: hsv.s, v: hsv.v };
            syncColorUI({ skipRgbInputs: true });
        });
        input.addEventListener('blur', () => {
            syncColorUI({ updateCanvas: false });
        });
    });

    watercolorSelect.addEventListener('change', (e) => {
        const idx = parseInt(e.target.value, 10);
        if (Number.isNaN(idx) || !watercolorPaints[idx]) {
            watercolorMeta.textContent = '';
            watercolorMeta.classList.add('hidden');
            return;
        }
        const paint = watercolorPaints[idx];
        const rgb = Array.isArray(paint.rgb) && paint.rgb.length === 3
            ? { r: paint.rgb[0], g: paint.rgb[1], b: paint.rgb[2] }
            : hexToRgb(paint.hex);
        if (!rgb) return;

        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        currentHsv = { h: hsv.s === 0 ? currentHsv.h : hsv.h, s: hsv.s, v: hsv.v };
        watercolorMeta.textContent = `${paint.pigment} · ${paint.opacity}`;
        watercolorMeta.classList.remove('hidden');
        syncColorUI({ skipWatercolorMatch: true });
    });

    shapeTransparencyInput.addEventListener('input', (e) => {
        currentTransparency = clamp(parseInt(e.target.value, 10) || 0, 0, 100);
        shapeTransparencyVal.textContent = `${currentTransparency}%`;
        const opacity = getCurrentOpacity();
        shapeColorSwatch.style.opacity = opacity;
        board.updateSelectedShapeStyle({ opacity });
    });

    board.onShapeSelect(({ color, opacity }) => {
        const rgb = hexToRgb(color);
        if (rgb) {
            const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
            currentHsv = { h: hsv.s === 0 ? currentHsv.h : hsv.h, s: hsv.s, v: hsv.v };
        }
        currentTransparency = clamp(Math.round((1 - opacity) * 100), 0, 100);
        shapeTransparencyInput.value = currentTransparency;
        shapeTransparencyVal.textContent = `${currentTransparency}%`;
        syncColorUI({ updateCanvas: false });
    });

    syncColorUI({ updateCanvas: false });
    loadWatercolors();

    // Shape Colors
    bgColorInput.addEventListener('input', (e) => board.setBackgroundColor(e.target.value));
    
    gridHueInput.addEventListener('input', (e) => {
        board.setGridColor(`hsl(${e.target.value}, 100%, 50%)`);
    });
    
    gridOpacityInput.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        gridOpacityVal.textContent = `${Math.round(val * 100)}%`;
        board.setGridOpacity(val);
    });

    // Add Shapes
    shapeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            board.addShape(btn.dataset.shape, shapeColorInput.value, getCurrentOpacity());
        });
    });

    // Ratios
    ratioButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            ratioButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            currentRatio = btn.dataset.ratio;
            board.setRatio(currentRatio);
            
            // Toggle orientation controls
            if (currentRatio !== '1:1') {
                orientationControls.classList.remove('hidden');
            } else {
                orientationControls.classList.add('hidden');
                isLandscape = false;
                board.setIsLandscape(false);
                btnOrientation.textContent = 'Landscape';
            }
            
            // Toggle spiral controls
            if (currentRatio === '4:5' || currentRatio === '2:3') {
                spiralControls.classList.remove('hidden');
            } else {
                spiralControls.classList.add('hidden');
            }
        });
    });

    // Orientation
    btnOrientation.addEventListener('click', () => {
        isLandscape = !isLandscape;
        btnOrientation.textContent = isLandscape ? 'Portrait' : 'Landscape';
        board.setIsLandscape(isLandscape);
    });

    // Spiral
    btnRotateSpiral.addEventListener('click', () => {
        flipSpiral = (flipSpiral + 1) % 4;
        board.setFlipSpiral(flipSpiral);
    });

    btnFlipSpiral.addEventListener('click', () => {
        isFlippedH = !isFlippedH;
        board.setIsFlippedH(isFlippedH);
        btnFlipSpiral.classList.toggle('active', isFlippedH);
    });

    // Reset
    btnReset.addEventListener('click', () => {
        board.clearCanvas();
        wasOptimized = false;
        clearResults();
    });

    // -- Actions (Heuristic Mock) --
    
    function clearResults() {
        sessionHistory = [];
        historyFeed.innerHTML = '';
        scorePanel.classList.add('hidden');
    }

    function appendHistoryCard(type, data) {
        const card = document.createElement('div');
        card.className = 'result-panel';
        card.style.marginBottom = '1.5rem';
        card.style.borderLeft = `4px solid ${type === 'analyze' ? 'var(--primary-color)' : 'var(--secondary-color)'}`;
        
        const title = document.createElement('h3');
        title.style.color = type === 'analyze' ? 'var(--primary-color)' : 'var(--secondary-color)';
        title.textContent = type === 'analyze' ? `Analysis - Score: ${data.score}/10` : 'Suggestion Logic';
        card.appendChild(title);

        if (data.image) {
            const img = document.createElement('img');
            img.src = data.image;
            img.style.maxWidth = '150px';
            img.style.border = '1px solid #ccc';
            img.style.marginTop = '0.5rem';
            img.style.marginBottom = '0.75rem';
            img.style.borderRadius = '4px';
            img.style.display = 'block';
            card.appendChild(img);
        }

        const p = document.createElement('p');
        p.textContent = data.paragraph || data.narrative;
        card.appendChild(p);

        if (data.improvements && data.improvements.length > 0) {
            const impSec = document.createElement('div');
            impSec.className = 'improvements-section';
            impSec.style.marginTop = '1rem';
            
            const h4 = document.createElement('h4');
            h4.textContent = 'Recommendations';
            impSec.appendChild(h4);

            const ul = document.createElement('ul');
            data.improvements.forEach(imp => {
                const li = document.createElement('li');
                li.textContent = imp;
                ul.appendChild(li);
            });
            impSec.appendChild(ul);
            card.appendChild(impSec);
        }

        // Append to show newest at the bottom (chronological order)
        historyFeed.appendChild(card);
    }

    btnAnalyze.addEventListener('click', () => {
        btnAnalyze.disabled = true;
        btnAnalyze.textContent = 'Analyzing...';
        
        // Hide score temporarily
        scorePanel.classList.add('hidden');

        // Simulate network delay for effect
        setTimeout(() => {
            const shapeData = board.getShapeData();
            const currentEvalImage = board.exportBoxImage();
            
            // Heuristic Analysis
            let score = 5;
            let paragraph = "";
            let improvements = [];
            
            if (shapeData.length === 0) {
                score = 0;
                paragraph = "The canvas is completely empty. A composition requires elements to interact with the space.";
                improvements.push("Add some shapes to the canvas to begin composing.");
            } else if (shapeData.length === 1) {
                score = 4;
                paragraph = "A single shape can create a strong focal point, but it often lacks dynamic tension unless placed carefully off-center.";
                improvements.push("Try adding contrasting shapes to create balance or tension.");
                improvements.push("Move the shape off the exact center to align with a rule-of-thirds intersection.");
            } else {
                const { w, h, type } = board.getBoxDimensions();
                
                // Calculate Spread
                const lefts = shapeData.map(s => s.left);
                const tops = shapeData.map(s => s.top);
                const spreadX = Math.max(...lefts) - Math.min(...lefts);
                const spreadY = Math.max(...tops) - Math.min(...tops);
                const areaSpread = (spreadX * spreadY) / (w * h);
                
                // Calculate Balance (Center of Mass)
                const cmX = lefts.reduce((a,b)=>a+b,0) / shapeData.length;
                const cmY = tops.reduce((a,b)=>a+b,0) / shapeData.length;
                const balanceScoreX = Math.abs(cmX - w/2) / (w/2); // 0 = perfectly balanced, 1 = perfectly unbalanced
                const balanceScoreY = Math.abs(cmY - h/2) / (h/2);
                const overallBalance = (balanceScoreX + balanceScoreY) / 2;

                // Calculate Focal Distance
                const isGolden = type === 'golden';
                const p1 = isGolden ? 0.382 : 0.33;
                const p2 = isGolden ? 0.618 : 0.66;
                const intersections = [
                    {x: w*p1, y: h*p1}, {x: w*p2, y: h*p1},
                    {x: w*p1, y: h*p2}, {x: w*p2, y: h*p2}
                ];
                let focalHits = 0;
                shapeData.forEach(shape => {
                    let minD = Infinity;
                    intersections.forEach(pt => {
                        const d = Math.hypot(pt.x - shape.left, pt.y - shape.top);
                        if (d < minD) minD = d;
                    });
                    if (minD < w * 0.15) focalHits++; // within 15% of width
                });

                // Scoring
                score = 6;
                if (areaSpread > 0.3) score += 1;
                if (overallBalance < 0.3) score += 1; // good balance
                if (focalHits > 0) score += 1;
                if (focalHits > Math.floor(shapeData.length / 2)) score += 1;

                score = Math.min(10, Math.max(1, score));

                // Synthesize Text randomly
                const balanceTexts = [
                    overallBalance < 0.2 ? "The visual weight is exceptionally well-balanced across the canvas." : "The composition leans heavily towards one side, creating high tension.",
                    overallBalance < 0.2 ? "Excellent equilibrium is maintained between the shapes." : "The elements are shifted off-center, which can be striking if intentional."
                ];

                const spreadTexts = [
                    areaSpread < 0.15 ? "The elements are tightly clustered together, forming a dense focal mass." : "Shapes are nicely spread out, activating the negative space.",
                    areaSpread < 0.15 ? "A high concentration of shapes creates a single, dominant heavy spot." : "The elements breathe well across the composition, making good use of the format."
                ];

                const focalTexts = [
                    focalHits > 0 ? `Good alignment! ${focalHits} element(s) hit key intersections perfectly.` : "Most elements are floating away from standard structural grid lines.",
                    focalHits > 0 ? `The eye is guided naturally because of strong placement near power points.` : "You might want to align major elements with the rule of thirds to anchor them better."
                ];

                const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

                paragraph = `${pickRandom(balanceTexts)} ${pickRandom(spreadTexts)} ${pickRandom(focalTexts)}`;

                if (overallBalance > 0.5) improvements.push("Try moving some elements to the opposite side to stabilize the composition.");
                if (areaSpread < 0.15) improvements.push("Spread your shapes out a bit more to avoid dead negative space.");
                if (focalHits === 0) improvements.push("Nudge your primary shape towards a 1/3rd or 2/3rd intersection.");
            }

            const resultObj = { 
                type: 'analyze', 
                score, 
                paragraph, 
                improvements, 
                image: currentEvalImage 
            };
            
            sessionHistory.push(resultObj);
            appendHistoryCard('analyze', resultObj);

            scoreValue.textContent = score;
            scorePanel.classList.remove('hidden');
            
            // Scroll to the bottom of the feed
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
            
            btnAnalyze.textContent = 'Analyze';
            btnAnalyze.disabled = false;
        }, 800);
    });

    /*
    btnOptimize.addEventListener('click', () => {
        const shapeData = board.getShapeData();
        if (shapeData.length === 0) {
            alert("No shapes on canvas to optimize!");
            return;
        }

        btnOptimize.disabled = true;
        btnOptimize.textContent = 'Optimizing...';
        

        setTimeout(() => {
            // Heuristic Optimization
            const { w, h } = board.getBoxDimensions();
            
            const intersections = [
                {x: w*0.33, y: h*0.33},
                {x: w*0.66, y: h*0.33},
                {x: w*0.33, y: h*0.66},
                {x: w*0.66, y: h*0.66}
            ];
            
            const optimizedShapes = shapeData.map(shape => {
                let nearest = intersections[0];
                let minDist = Infinity;
                
                // Calculate current center of shape
                const centerX = shape.left + (shape.width / 2);
                const centerY = shape.top + (shape.height / 2);

                intersections.forEach(pt => {
                    const dist = Math.hypot(pt.x - centerX, pt.y - centerY);
                    if (dist < minDist) {
                        minDist = dist;
                        nearest = pt;
                    }
                });
                
                // Move directly to the intersection (align center to intersection)
                let newLeft = nearest.x - (shape.width / 2);
                let newTop = nearest.y - (shape.height / 2);
                
                // Constrain to canvas to prevent bleeding off edge
                newLeft = Math.max(0, Math.min(newLeft, w - shape.width));
                newTop = Math.max(0, Math.min(newTop, h - shape.height));

                return {
                    id: shape.id,
                    left: newLeft,
                    top: newTop,
                    scaleX: shape.scaleX,
                    scaleY: shape.scaleY,
                    angle: shape.angle + (Math.random() * 6 - 3) // very slight rotation tweak
                };
            });

            board.applyOptimization(optimizedShapes);
            
            wasOptimized = true;
            
            const suggestObj = {
                type: 'suggest',
                narrative: "Suggestion Logic Applied:\nShapes were aligned directly to their nearest rule-of-thirds intersection to create strong focal points. They were also constrained within the canvas bounds to prevent the eye from being dragged off the page."
            };
            
            sessionHistory.push(suggestObj);
            appendHistoryCard('suggest', suggestObj);
            
            // Scroll to the bottom of the feed
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
            
            btnOptimize.textContent = 'Suggest';
            btnOptimize.disabled = false;
        }, 800);
    });
    */

    // -- PDF Export --
    function getRatios() {
        let wRatio = 1; let hRatio = 1;
        if (currentRatio === '4:5') { wRatio = 4; hRatio = 5; }
        else if (currentRatio === '3:4') { wRatio = 3; hRatio = 4; }
        else if (currentRatio === '2:3') { wRatio = 2; hRatio = 3; }

        if (isLandscape && currentRatio !== '1:1') {
            const temp = wRatio;
            wRatio = hRatio;
            hRatio = temp;
        }
        return { wRatio, hRatio };
    }

    btnExportPdf.addEventListener('click', () => {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'in', format: [8.5, 11] });
        const { wRatio, hRatio } = getRatios();

        if (sessionHistory.length === 0) {
            // Full size export
            const currentCanvasImage = board.exportBoxImage();
            if (!currentCanvasImage) return;

            const margin = 0.5;
            const maxW = 8.5 - margin * 2;
            const maxH = 11 - margin * 2;

            let imgWidth = maxW;
            let imgHeight = maxW * (hRatio / wRatio);

            if (imgHeight > maxH) {
                imgHeight = maxH;
                imgWidth = maxH * (wRatio / hRatio);
            }

            const marginX = (8.5 - imgWidth) / 2;
            const marginY = (11 - imgHeight) / 2;

            pdf.addImage(currentCanvasImage, 'PNG', marginX, marginY, imgWidth, imgHeight);
            pdf.save("artwork.pdf");
            return;
        }

        let currentY = 0.75; // Starting Y position

        const drawSection = (title, imageBase64, scoreText, paragraphText, improvementsList) => {
            // If nearing bottom of page, add a new page
            if (currentY > 6.0 && imageBase64) {
                pdf.addPage();
                currentY = 0.75;
            } else if (currentY > 9.5) {
                pdf.addPage();
                currentY = 0.75;
            }

            // Draw title
            pdf.setFontSize(14);
            pdf.setFont("helvetica", "bold");
            pdf.text(title, 1.0, currentY);
            currentY += 0.2;

            if (imageBase64) {
                // Draw image
                const maxWidth = 3.0;
                let imgWidth = maxWidth;
                let imgHeight = maxWidth;
                if (hRatio > wRatio) {
                    imgHeight = maxWidth;
                    imgWidth = maxWidth * (wRatio / hRatio);
                } else if (wRatio > hRatio) {
                    imgWidth = maxWidth;
                    imgHeight = maxWidth * (hRatio / wRatio);
                }

                pdf.addImage(imageBase64, 'PNG', 1.0, currentY, imgWidth, imgHeight);
                currentY += imgHeight + 0.3;
            }

            if (scoreText) {
                pdf.setFontSize(12);
                pdf.setFont("helvetica", "bold");
                pdf.text(scoreText, 1.0, currentY);
                currentY += 0.25;
            }

            if (paragraphText) {
                pdf.setFontSize(10);
                pdf.setFont("helvetica", "normal");
                const splitText = pdf.splitTextToSize(paragraphText, 6.5);
                pdf.text(splitText, 1.0, currentY);
                currentY += (splitText.length * 0.2);
            }

            if (improvementsList && improvementsList.length > 0) {
                currentY += 0.15;
                pdf.setFont("helvetica", "bold");
                pdf.text("Recommendations:", 1.0, currentY);
                currentY += 0.2;
                pdf.setFont("helvetica", "normal");
                improvementsList.forEach(imp => {
                    const splitImp = pdf.splitTextToSize(`• ${imp}`, 6.5);
                    pdf.text(splitImp, 1.0, currentY);
                    currentY += (splitImp.length * 0.2);
                });
            }
            currentY += 0.5; // space before next section
        };
        
        sessionHistory.forEach((item, index) => {
            if (item.type === 'analyze') {
                drawSection(`Evaluation (Step ${index + 1})`, item.image, `Score: ${item.score}/10`, item.paragraph, item.improvements);
            } else if (item.type === 'suggest') {
                drawSection(`Suggestion (Step ${index + 1})`, null, null, item.narrative, null);
            }
        });

        pdf.save("artwork.pdf");
    });
});
