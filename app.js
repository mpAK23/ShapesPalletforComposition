document.addEventListener('DOMContentLoaded', () => {
    const board = new CanvasBoard('composition-canvas');
    board.init();

    // -- UI Elements --
    const btnAnalyze = document.getElementById('btn-analyze');
    const btnOptimize = document.getElementById('btn-optimize');
    const btnExportPdf = document.getElementById('btn-export-pdf');
    const btnReset = document.getElementById('btn-reset');

    const shapeColorInput = document.getElementById('shape-color');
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
            board.addShape(btn.dataset.shape, shapeColorInput.value);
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
                const { w, h } = board.getBoxDimensions();
                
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
                const intersections = [
                    {x: w*0.33, y: h*0.33}, {x: w*0.66, y: h*0.33},
                    {x: w*0.33, y: h*0.66}, {x: w*0.66, y: h*0.66}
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
