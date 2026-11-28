const CANVAS_SIZE = 800;

class CanvasBoard {
    constructor(canvasId) {
        this.canvasId = canvasId;
        this.fabricCanvas = null;
        this.ratio = '1:1';
        this.isLandscape = false;
        this.flipSpiral = 0;
        this.isFlippedH = false;
        this.backgroundColor = '#ffffff';
        this.gridColor = '#eab308';
        this.gridOpacity = 0.8;
        
        // Context menu DOM elements
        this.contextMenu = document.getElementById('context-menu');
        this.ctxForward = document.getElementById('ctx-forward');
        this.ctxBack = document.getElementById('ctx-back');
        this.ctxDelete = document.getElementById('ctx-delete');
        this.activeContextTarget = null;

        // Offscreen canvases for subtractive pigment compositing
        this.compCanvas = document.createElement('canvas');
        this.compCtx = this.compCanvas.getContext('2d', { willReadFrequently: true });
        this.layerCanvas = document.createElement('canvas');
        this.layerCtx = this.layerCanvas.getContext('2d', { willReadFrequently: true });
        this._isCompositing = false;
        this._clipboard = null;
        this._pasteCount = 0;
        this._undoStack = [];
        this._maxUndoSteps = 10;
        this._isRestoringUndo = false;
        this._undoDebounceTimer = null;
    }

    isSystemObject(obj) {
        return !obj || obj.id === 'bgRect' || obj.id === 'boxBorder' || obj.id === 'gridLine' || obj.id === 'pigmentComposite';
    }

    getUserShapes() {
        if (!this.fabricCanvas) return [];
        return this.fabricCanvas.getObjects().filter(o => !this.isSystemObject(o));
    }

    keepOverlaysOnTop() {
        if (!this.fabricCanvas) return;
        const objects = this.fabricCanvas.getObjects();
        const bgRect = objects.find(o => o.id === 'bgRect');
        const pigmentComposite = objects.find(o => o.id === 'pigmentComposite');
        const gridLines = objects.filter(o => o.id === 'gridLine');
        const boxBorder = objects.find(o => o.id === 'boxBorder');

        if (bgRect) bgRect.sendToBack();
        if (pigmentComposite) pigmentComposite.bringToFront();
        gridLines.forEach(line => line.bringToFront());
        if (boxBorder) boxBorder.bringToFront();
    }

    copySelected() {
        if (!this.fabricCanvas) return false;
        const activeObj = this.fabricCanvas.getActiveObject();
        if (!activeObj || this.isSystemObject(activeObj)) return false;

        activeObj.clone((cloned) => {
            this._clipboard = cloned;
            this._pasteCount = 0;
        }, ['id', 'shapeType', 'controlPoints', 'curveMode', 'cornerColor', 'cornerStrokeColor', 'transparentCorners', 'cornerSize', 'padding', 'cornerStyle']);
        return true;
    }

    pasteClipboard() {
        if (!this.fabricCanvas || !this._clipboard) return false;

        this._pasteCount += 1;
        const offset = 15 * this._pasteCount;

        this._clipboard.clone((clonedObj) => {
            this.fabricCanvas.discardActiveObject();
            clonedObj.set({
                left: clonedObj.left + offset,
                top: clonedObj.top + offset,
                evented: true
            });

            const configureCloned = (obj) => {
                obj.id = `shape_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
                if (Array.isArray(obj.controlPoints)) {
                    obj.controlPoints = obj.controlPoints.map(pt => ({ x: pt.x, y: pt.y }));
                    this.attachDistortControls(obj);
                } else {
                    obj.setControlsVisibility({
                        mt: false, mb: false, ml: false, mr: false,
                        bl: true, br: true, tl: true, tr: true, mtr: true
                    });
                }
            };

            if (clonedObj.type === 'activeSelection') {
                clonedObj.canvas = this.fabricCanvas;
                clonedObj.forEachObject((obj) => {
                    configureCloned(obj);
                    this.fabricCanvas.add(obj);
                });
                clonedObj.setCoords();
            } else {
                configureCloned(clonedObj);
                this.fabricCanvas.add(clonedObj);
            }

            this.keepOverlaysOnTop();
            this.fabricCanvas.setActiveObject(clonedObj);
            this.fabricCanvas.requestRenderAll();
            this.saveUndoState();
        }, ['id', 'shapeType', 'controlPoints', 'curveMode', 'cornerColor', 'cornerStrokeColor', 'transparentCorners', 'cornerSize', 'padding', 'cornerStyle']);

        return true;
    }

    serializeShapes() {
        const props = ['id', 'shapeType', 'controlPoints', 'curveMode', 'cornerColor', 'cornerStrokeColor', 'transparentCorners', 'cornerSize', 'padding', 'cornerStyle'];
        return JSON.stringify(this.getUserShapes().map(obj => obj.toObject(props)));
    }

    saveUndoState() {
        if (!this.fabricCanvas || this._isRestoringUndo) return;
        if (this._undoDebounceTimer) {
            clearTimeout(this._undoDebounceTimer);
            this._undoDebounceTimer = null;
        }
        const snapshot = this.serializeShapes();
        if (this._undoStack.length > 0 && this._undoStack[this._undoStack.length - 1] === snapshot) {
            return;
        }
        this._undoStack.push(snapshot);
        // Keep current state + up to 10 previous undo steps
        while (this._undoStack.length > this._maxUndoSteps + 1) {
            this._undoStack.shift();
        }
    }

    scheduleUndoSave() {
        if (!this.fabricCanvas || this._isRestoringUndo) return;
        if (this._undoDebounceTimer) {
            clearTimeout(this._undoDebounceTimer);
        }
        this._undoDebounceTimer = setTimeout(() => {
            this._undoDebounceTimer = null;
            this.saveUndoState();
        }, 300);
    }

    undo() {
        if (!this.fabricCanvas || this._isRestoringUndo) return false;
        if (this._undoDebounceTimer) {
            clearTimeout(this._undoDebounceTimer);
            this._undoDebounceTimer = null;
            this.saveUndoState();
        }
        if (this._undoStack.length <= 1) return false;

        this._undoStack.pop();
        const prevSnapshot = this._undoStack[this._undoStack.length - 1];
        let parsedShapes = [];
        try {
            parsedShapes = JSON.parse(prevSnapshot);
        } catch (_err) {
            return false;
        }

        this._isRestoringUndo = true;
        this.fabricCanvas.discardActiveObject();
        this.getUserShapes().forEach(obj => this.fabricCanvas.remove(obj));

        if (!parsedShapes.length) {
            this.keepOverlaysOnTop();
            this.fabricCanvas.renderAll();
            this._isRestoringUndo = false;
            return true;
        }

        fabric.util.enlivenObjects(parsedShapes, (enlivenedObjects) => {
            enlivenedObjects.forEach((obj) => {
                if (Array.isArray(obj.controlPoints)) {
                    obj.controlPoints = obj.controlPoints.map(pt => ({ x: pt.x, y: pt.y }));
                    this.attachDistortControls(obj);
                }
                this.fabricCanvas.add(obj);
            });
            this.keepOverlaysOnTop();
            this.fabricCanvas.renderAll();
            this._isRestoringUndo = false;
        });

        return true;
    }

    init() {
        this.fabricCanvas = new fabric.Canvas(this.canvasId, {
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            preserveObjectStacking: true,
            selection: true,
            uniformScaling: true,
            fireRightClick: true,
            stopContextMenu: true,
        });

        // Keydown for delete, copy (Ctrl+C), paste (Ctrl+V), and undo (Ctrl+Z)
        window.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) {
                return;
            }
            const isMod = e.ctrlKey || e.metaKey;
            const key = e.key.toLowerCase();

            if (isMod && key === 'z' && !e.shiftKey) {
                if (this.undo()) {
                    e.preventDefault();
                }
                return;
            }

            if (isMod && key === 'c') {
                if (this.copySelected()) {
                    e.preventDefault();
                }
                return;
            }

            if (isMod && key === 'v') {
                if (this.pasteClipboard()) {
                    e.preventDefault();
                }
                return;
            }

            if (e.key === 'Delete' || e.key === 'Backspace') {
                const activeObjects = this.fabricCanvas.getActiveObjects();
                if (activeObjects.length) {
                    activeObjects.forEach(obj => {
                        if (!this.isSystemObject(obj)) {
                            this.fabricCanvas.remove(obj);
                        }
                    });
                    this.fabricCanvas.discardActiveObject();
                    this.fabricCanvas.renderAll();
                    this.saveUndoState();
                }
            }
        });

        // Track interactive transforms (move, scale, rotate, green-handle distort) for Undo
        this.fabricCanvas.on('object:modified', () => {
            this.saveUndoState();
        });

        // Context Menu
        this.fabricCanvas.on('mouse:down', (options) => {
            if ((options.button === 3 || (options.e && options.e.button === 2)) && options.target) {
                if (this.isSystemObject(options.target)) {
                    this.hideContextMenu();
                    return;
                }
                this.fabricCanvas.setActiveObject(options.target);
                this.fabricCanvas.renderAll();
                
                const canvasRect = this.fabricCanvas.wrapperEl.getBoundingClientRect();
                const menuX = options.e.clientX - canvasRect.left;
                const menuY = options.e.clientY - canvasRect.top;
                
                this.showContextMenu(menuX, menuY, options.target);
            } else {
                this.hideContextMenu();
            }
        });

        this.setupContextMenuEvents();
        this.drawOverlays();
        this.saveUndoState();
    }

    showContextMenu(x, y, target) {
        this.activeContextTarget = target;
        this.contextMenu.style.left = `${x}px`;
        this.contextMenu.style.top = `${y}px`;
        this.contextMenu.classList.remove('hidden');
    }

    hideContextMenu() {
        this.contextMenu.classList.add('hidden');
        this.activeContextTarget = null;
    }

    setupContextMenuEvents() {
        this.ctxForward.addEventListener('click', () => {
            if (this.activeContextTarget) {
                this.activeContextTarget.bringToFront();
                this.keepOverlaysOnTop();
                this.fabricCanvas.renderAll();
                this.saveUndoState();
            }
            this.hideContextMenu();
        });

        this.ctxBack.addEventListener('click', () => {
            if (this.activeContextTarget) {
                const objects = this.fabricCanvas.getObjects();
                const bgRectIndex = objects.findIndex(o => o.id === 'bgRect');
                const safeBottomIndex = bgRectIndex !== -1 ? bgRectIndex + 1 : 0;
                this.activeContextTarget.moveTo(safeBottomIndex);
                this.fabricCanvas.renderAll();
                this.saveUndoState();
            }
            this.hideContextMenu();
        });

        this.ctxDelete.addEventListener('click', () => {
            if (this.activeContextTarget) {
                this.fabricCanvas.remove(this.activeContextTarget);
                this.fabricCanvas.discardActiveObject();
                this.fabricCanvas.renderAll();
                this.saveUndoState();
            }
            this.hideContextMenu();
        });
    }

    getBoxDimensions() {
        let dim = { w: 500, h: 500, type: 'thirds' };
        switch (this.ratio) {
            case '4:5': dim = { w: 400, h: 500, type: 'golden' }; break;
            case '3:4': dim = { w: 375, h: 500, type: 'thirds' }; break;
            case '2:3': dim = { w: 333, h: 500, type: 'golden' }; break;
            case '1:1':
            default: dim = { w: 500, h: 500, type: 'thirds' }; break;
        }
        if (this.isLandscape && this.ratio !== '1:1') {
            const temp = dim.w;
            dim.w = dim.h;
            dim.h = temp;
        }
        return dim;
    }

    setRatio(ratio) {
        this.ratio = ratio;
        this.drawOverlays();
    }

    setIsLandscape(isLandscape) {
        this.isLandscape = isLandscape;
        this.drawOverlays();
    }

    setFlipSpiral(flipSpiral) {
        this.flipSpiral = flipSpiral;
        this.drawOverlays();
    }

    setIsFlippedH(isFlippedH) {
        this.isFlippedH = isFlippedH;
        this.drawOverlays();
    }

    setBackgroundColor(color) {
        this.backgroundColor = color;
        this.drawOverlays();
    }

    setGridColor(color) {
        this.gridColor = color;
        this.drawOverlays();
    }

    setGridOpacity(opacity) {
        this.gridOpacity = opacity;
        this.drawOverlays();
    }

    drawOverlays() {
        if (!this.fabricCanvas) return;

        const { w, h, type } = this.getBoxDimensions();
        const offsetX = (CANVAS_SIZE - w) / 2;
        const offsetY = (CANVAS_SIZE - h) / 2;

        const objects = this.fabricCanvas.getObjects();
        objects.forEach(obj => {
            if (this.isSystemObject(obj)) {
                this.fabricCanvas.remove(obj);
            }
        });

        // Background Color Rect
        const bgRect = new fabric.Rect({
            id: 'bgRect', left: offsetX, top: offsetY, width: w, height: h,
            fill: this.backgroundColor, selectable: false, evented: false
        });
        this.fabricCanvas.insertAt(bgRect, 0);

        // Overflow Mask Canvas
        const tmpHtmlCanvas = document.createElement('canvas');
        tmpHtmlCanvas.width = CANVAS_SIZE;
        tmpHtmlCanvas.height = CANVAS_SIZE;
        const ctx = tmpHtmlCanvas.getContext('2d');
        ctx.fillStyle = 'rgba(200, 200, 200, 0.7)';
        ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        ctx.clearRect(offsetX, offsetY, w, h);
        this.fabricCanvas.setOverlayImage(tmpHtmlCanvas.toDataURL(), this.fabricCanvas.renderAll.bind(this.fabricCanvas), {
            originX: 'left', originY: 'top', opacity: 1
        });

        // Grid Lines
        const gridLineProps = {
            id: 'gridLine', stroke: this.gridColor, strokeWidth: 1.5,
            strokeDashArray: [3, 3], opacity: this.gridOpacity,
            selectable: false, evented: false,
        };
        const elementsToAdd = [];

        // Subtractive Pigment Compositor Layer (sits right above user shapes, below grid & border)
        const boardRef = this;
        const pigmentComposite = new fabric.Object({
            id: 'pigmentComposite',
            left: offsetX,
            top: offsetY,
            width: w,
            height: h,
            originX: 'left',
            originY: 'top',
            selectable: false,
            evented: false,
            objectCaching: false
        });
        pigmentComposite._render = function (renderCtx) {
            boardRef.renderPigmentComposite(renderCtx, w, h, offsetX, offsetY);
        };
        elementsToAdd.push(pigmentComposite);

        if (type === 'thirds') {
            const thirdV = w / 3;
            const thirdH = h / 3;
            elementsToAdd.push(
                new fabric.Line([offsetX + thirdV, offsetY, offsetX + thirdV, offsetY + h], gridLineProps),
                new fabric.Line([offsetX + thirdV * 2, offsetY, offsetX + thirdV * 2, offsetY + h], gridLineProps),
                new fabric.Line([offsetX, offsetY + thirdH, offsetX + w, offsetY + thirdH], gridLineProps),
                new fabric.Line([offsetX, offsetY + thirdH * 2, offsetX + w, offsetY + thirdH * 2], gridLineProps)
            );
        } else if (type === 'golden') {
            const g1V = w * 0.382; const g2V = w * 0.618;
            const g1H = h * 0.382; const g2H = h * 0.618;
            elementsToAdd.push(
                new fabric.Line([offsetX + g1V, offsetY, offsetX + g1V, offsetY + h], gridLineProps),
                new fabric.Line([offsetX + g2V, offsetY, offsetX + g2V, offsetY + h], gridLineProps),
                new fabric.Line([offsetX, offsetY + g1H, offsetX + w, offsetY + g1H], gridLineProps),
                new fabric.Line([offsetX, offsetY + g2H, offsetX + w, offsetY + g2H], gridLineProps)
            );

            let spiralStr = '';
            const x = offsetX; const y = offsetY;

            const buildM = (percentX, percentY) => {
                const px = this.isFlippedH ? x + w - (percentX * w) : x + percentX * w;
                const py = y + percentY * h;
                return `M ${px} ${py}`;
            };

            const buildArc = (rx, ry, endX, endY) => {
                const ex = this.isFlippedH ? x + w - (endX * w) : x + endX * w;
                const ey = y + endY * h;
                const sf = this.isFlippedH ? 0 : 1;
                return `A ${rx * w} ${ry * h} 0 0 ${sf} ${ex} ${ey}`;
            };

            if (this.flipSpiral === 0) {
                spiralStr = `
                    ${buildM(0, 0.618)}
                    ${buildArc(0.618, 0.618, 0.618, 0)}
                    ${buildArc(0.382, 0.382, 1, 0.382)}
                    ${buildArc(0.236, 0.236, 0.764, 0.618)}
                    ${buildArc(0.146, 0.146, 0.618, 0.472)}
                `;
            } else if (this.flipSpiral === 1) {
                spiralStr = `
                    ${buildM(0.382, 0)}
                    ${buildArc(0.618, 0.618, 1, 0.618)}
                    ${buildArc(0.382, 0.382, 0.618, 1)}
                    ${buildArc(0.236, 0.236, 0.382, 0.764)}
                    ${buildArc(0.146, 0.146, 0.528, 0.618)}
                `;
            } else if (this.flipSpiral === 2) {
                spiralStr = `
                    ${buildM(1, 0.382)}
                    ${buildArc(0.618, 0.618, 0.382, 1)}
                    ${buildArc(0.382, 0.382, 0, 0.618)}
                    ${buildArc(0.236, 0.236, 0.236, 0.382)}
                    ${buildArc(0.146, 0.146, 0.382, 0.528)}
                `;
            } else {
                spiralStr = `
                    ${buildM(0.618, 1)}
                    ${buildArc(0.618, 0.618, 0, 0.382)}
                    ${buildArc(0.382, 0.382, 0.382, 0)}
                    ${buildArc(0.236, 0.236, 0.618, 0.236)}
                    ${buildArc(0.146, 0.146, 0.472, 0.382)}
                `;
            }

            elementsToAdd.push(
                new fabric.Path(spiralStr.trim(), {
                    id: 'gridLine', fill: 'transparent', stroke: this.gridColor,
                    strokeWidth: 1.5, strokeDashArray: [4, 4], opacity: this.gridOpacity,
                    selectable: false, evented: false
                })
            );
        }

        // Box Border
        const boxBorder = new fabric.Rect({
            id: 'boxBorder', left: offsetX, top: offsetY, width: w - 2, height: h - 2,
            fill: 'transparent', stroke: '#475569', strokeWidth: 2, strokeDashArray: [5, 5],
            selectable: false, evented: false,
        });
        elementsToAdd.push(boxBorder);

        this.fabricCanvas.add(...elementsToAdd);
        this.keepOverlaysOnTop();
        this.fabricCanvas.renderAll();
    }

    renderPigmentComposite(targetCtx, boxW, boxH, offsetX, offsetY) {
        if (this._isCompositing || !window.PigmentMix) return;
        const shapes = this.getUserShapes();
        const hasTransparent = shapes.some(s => (typeof s.opacity === 'number' ? s.opacity : 1) < 1);
        if (!hasTransparent) return;

        this._isCompositing = true;
        try {
            if (this.compCanvas.width !== boxW || this.compCanvas.height !== boxH) {
                this.compCanvas.width = boxW;
                this.compCanvas.height = boxH;
                this.layerCanvas.width = boxW;
                this.layerCanvas.height = boxH;
            }

            const compCtx = this.compCtx;
            const layerCtx = this.layerCtx;

            compCtx.fillStyle = this.backgroundColor;
            compCtx.fillRect(0, 0, boxW, boxH);
            const dstImg = compCtx.getImageData(0, 0, boxW, boxH);
            const dstData = dstImg.data;
            const tmpRgb = [0, 0, 0];

            for (let i = 0; i < shapes.length; i++) {
                const shape = shapes[i];
                const shapeOpacity = typeof shape.opacity === 'number' ? shape.opacity : 1;
                if (shapeOpacity <= 0) continue;

                const rect = shape.group
                    ? shape.group.getBoundingRect(true, true)
                    : shape.getBoundingRect(true, true);

                const bx = Math.max(0, Math.floor(rect.left - offsetX) - 2);
                const by = Math.max(0, Math.floor(rect.top - offsetY) - 2);
                const bx2 = Math.min(boxW, Math.ceil(rect.left + rect.width - offsetX) + 2);
                const by2 = Math.min(boxH, Math.ceil(rect.top + rect.height - offsetY) + 2);
                const bw = bx2 - bx;
                const bh = by2 - by;
                if (bw <= 0 || bh <= 0) continue;

                layerCtx.clearRect(bx, by, bw, bh);
                layerCtx.save();
                layerCtx.translate(-offsetX, -offsetY);

                const origOpacity = shape.opacity;
                shape.opacity = 1;
                if (shape.group) {
                    shape.group.transform(layerCtx);
                }
                shape.render(layerCtx);
                shape.opacity = origOpacity;
                layerCtx.restore();

                const srcData = layerCtx.getImageData(bx, by, bw, bh).data;
                const colorStr = shape.shapeType === 'line' ? shape.stroke : shape.fill;
                const fgRgb = window.PigmentMix.parseCssColor(colorStr);
                const fgKs = window.PigmentMix.rgbToKS(fgRgb[0], fgRgb[1], fgRgb[2], new Float64Array(window.PigmentMix.BANDS));
                const cache = new Map();

                for (let y = 0; y < bh; y++) {
                    const rowOffsetDst = ((by + y) * boxW + bx) * 4;
                    const rowOffsetSrc = (y * bw) * 4;
                    for (let x = 0; x < bw; x++) {
                        const sIdx = rowOffsetSrc + x * 4;
                        const layerAlpha = srcData[sIdx + 3];
                        if (layerAlpha === 0) continue;

                        const dIdx = rowOffsetDst + x * 4;
                        const effAlpha = (layerAlpha / 255) * shapeOpacity;

                        if (effAlpha >= 0.996) {
                            dstData[dIdx] = fgRgb[0];
                            dstData[dIdx + 1] = fgRgb[1];
                            dstData[dIdx + 2] = fgRgb[2];
                            dstData[dIdx + 3] = 255;
                        } else {
                            const dr = dstData[dIdx];
                            const dg = dstData[dIdx + 1];
                            const db = dstData[dIdx + 2];
                            const key = ((dr << 16) | (dg << 8) | db) * 256 + layerAlpha;
                            let packed = cache.get(key);
                            if (packed === undefined) {
                                window.PigmentMix.mixWithPrecomputedFg(dr, dg, db, fgKs, effAlpha, tmpRgb);
                                packed = (tmpRgb[0] << 16) | (tmpRgb[1] << 8) | tmpRgb[2];
                                cache.set(key, packed);
                            }
                            dstData[dIdx] = (packed >> 16) & 255;
                            dstData[dIdx + 1] = (packed >> 8) & 255;
                            dstData[dIdx + 2] = packed & 255;
                            dstData[dIdx + 3] = 255;
                        }
                    }
                }
            }

            compCtx.putImageData(dstImg, 0, 0);
            targetCtx.drawImage(this.compCanvas, -boxW / 2, -boxH / 2);
        } finally {
            this._isCompositing = false;
        }
    }

    buildPathCommands(points, curveMode) {
        if (!points || points.length === 0) return [];

        if (curveMode === 'quadratic-line' && points.length === 3) {
            const [p0, mid, p2] = points;
            // Choose control point so the quadratic curve passes directly through `mid`
            const qx = 2 * mid.x - 0.5 * (p0.x + p2.x);
            const qy = 2 * mid.y - 0.5 * (p0.y + p2.y);
            return [
                ['M', p0.x, p0.y],
                ['Q', qx, qy, p2.x, p2.y]
            ];
        }

        if (curveMode === 'smooth-closed' && points.length >= 3) {
            const n = points.length;
            // 3/16 tension gives a near-exact circle for 8 points while smoothly stretching when pulled
            const t = 0.1875;
            const cmds = [['M', points[0].x, points[0].y]];
            for (let i = 0; i < n; i++) {
                const pPrev = points[(i - 1 + n) % n];
                const p0 = points[i];
                const p1 = points[(i + 1) % n];
                const pNext = points[(i + 2) % n];

                const cp1x = p0.x + (p1.x - pPrev.x) * t;
                const cp1y = p0.y + (p1.y - pPrev.y) * t;
                const cp2x = p1.x - (pNext.x - p0.x) * t;
                const cp2y = p1.y - (pNext.y - p0.y) * t;
                cmds.push(['C', cp1x, cp1y, cp2x, cp2y, p1.x, p1.y]);
            }
            cmds.push(['Z']);
            return cmds;
        }

        // Default: closed polygon path
        const cmds = [['M', points[0].x, points[0].y]];
        for (let i = 1; i < points.length; i++) {
            cmds.push(['L', points[i].x, points[i].y]);
        }
        cmds.push(['Z']);
        return cmds;
    }

    getInitialShapeSpec(shapeType) {
        switch (shapeType) {
            case 'circle': {
                const pts = [];
                const r = 50;
                for (let i = 0; i < 8; i++) {
                    const angle = (i * Math.PI) / 4;
                    pts.push({
                        x: r + r * Math.cos(angle),
                        y: r + r * Math.sin(angle)
                    });
                }
                return { points: pts, curveMode: 'smooth-closed' };
            }
            case 'line':
                return {
                    points: [{ x: 0, y: 50 }, { x: 50, y: 30 }, { x: 100, y: 50 }],
                    curveMode: 'quadratic-line'
                };
            case 'star':
                return {
                    points: [
                        { x: 50, y: 0 }, { x: 61, y: 35 }, { x: 98, y: 35 },
                        { x: 68, y: 57 }, { x: 79, y: 91 }, { x: 50, y: 70 },
                        { x: 21, y: 91 }, { x: 32, y: 57 }, { x: 2, y: 35 },
                        { x: 39, y: 35 }
                    ],
                    curveMode: 'polygon'
                };
            case 'triangle':
                return {
                    points: [
                        { x: 50, y: 0 }, { x: 75, y: 50 }, { x: 100, y: 100 },
                        { x: 50, y: 100 }, { x: 0, y: 100 }, { x: 25, y: 50 }
                    ],
                    curveMode: 'polygon'
                };
            case 'trapezoid':
                return {
                    points: [
                        { x: 25, y: 0 }, { x: 50, y: 0 }, { x: 75, y: 0 },
                        { x: 87.5, y: 50 }, { x: 100, y: 100 }, { x: 50, y: 100 },
                        { x: 0, y: 100 }, { x: 12.5, y: 50 }
                    ],
                    curveMode: 'polygon'
                };
            case 'square':
            default:
                return {
                    points: [
                        { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 },
                        { x: 100, y: 50 }, { x: 100, y: 100 }, { x: 50, y: 100 },
                        { x: 0, y: 100 }, { x: 0, y: 50 }
                    ],
                    curveMode: 'polygon'
                };
        }
    }

    attachDistortControls(shape) {
        const boardRef = this;
        const baseControls = fabric.Object.prototype.controls;

        // Keep all blue outer sizer handles (corners for proportional scale, sides for stretching) + rotation
        const controls = {
            tl: baseControls.tl,
            tr: baseControls.tr,
            bl: baseControls.bl,
            br: baseControls.br,
            mt: baseControls.mt,
            mb: baseControls.mb,
            ml: baseControls.ml,
            mr: baseControls.mr,
            mtr: baseControls.mtr
        };

        const renderGreenHandle = (ctx, left, top) => {
            ctx.save();
            ctx.beginPath();
            ctx.arc(left, top, 5.5, 0, Math.PI * 2, false);
            ctx.fillStyle = '#16a34a';
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
            ctx.restore();
        };

        shape.controlPoints.forEach((_pt, index) => {
            controls[`distort_${index}`] = new fabric.Control({
                cursorStyle: 'pointer',
                actionName: 'distortPoint',
                render: renderGreenHandle,
                positionHandler: function (_dim, finalMatrix, fabricObject) {
                    const pt = fabricObject.controlPoints[index];
                    const x = pt.x - fabricObject.pathOffset.x;
                    const y = pt.y - fabricObject.pathOffset.y;
                    return fabric.util.transformPoint(
                        { x, y },
                        fabric.util.multiplyTransformMatrices(
                            fabricObject.canvas.viewportTransform,
                            fabricObject.calcTransformMatrix()
                        )
                    );
                },
                actionHandler: function (_eventData, transform, x, y) {
                    const target = transform.target;
                    const oldMatrix = target.calcTransformMatrix();

                    // Convert dragged pointer into target's raw path coordinates
                    const localPt = fabric.util.transformPoint(
                        { x, y },
                        fabric.util.invertTransform(oldMatrix)
                    );
                    const rawX = localPt.x + target.pathOffset.x;
                    const rawY = localPt.y + target.pathOffset.y;

                    // Remember canvas position of raw origin (0, 0) so all other vertices stay pinned
                    const oldRefCanvas = fabric.util.transformPoint(
                        { x: -target.pathOffset.x, y: -target.pathOffset.y },
                        oldMatrix
                    );

                    target.controlPoints[index] = { x: rawX, y: rawY };
                    target.path = boardRef.buildPathCommands(target.controlPoints, target.curveMode);

                    const dims = target._calcDimensions();
                    target.width = dims.width;
                    target.height = dims.height;
                    target.pathOffset = new fabric.Point(
                        dims.left + dims.width / 2,
                        dims.top + dims.height / 2
                    );

                    const newMatrix = target.calcTransformMatrix();
                    const newRefCanvas = fabric.util.transformPoint(
                        { x: -target.pathOffset.x, y: -target.pathOffset.y },
                        newMatrix
                    );

                    target.left += oldRefCanvas.x - newRefCanvas.x;
                    target.top += oldRefCanvas.y - newRefCanvas.y;
                    target.dirty = true;
                    target.setCoords();
                    return true;
                }
            });
        });

        shape.controls = controls;
    }

    addShape(shapeType, color, opacity = 1) {
        if (!this.fabricCanvas) return;

        const { w, h } = this.getBoxDimensions();
        const offsetX = (CANVAS_SIZE - w) / 2;
        const offsetY = (CANVAS_SIZE - h) / 2;

        const shapeId = `shape_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const { points, curveMode } = this.getInitialShapeSpec(shapeType);
        const pathCmds = this.buildPathCommands(points, curveMode);

        const commonProps = {
            id: shapeId,
            shapeType: shapeType,
            controlPoints: points,
            curveMode: curveMode,
            left: offsetX + 50,
            top: offsetY + 50,
            fill: shapeType === 'line' ? 'transparent' : color,
            opacity: opacity,
            cornerColor: '#2563eb',
            cornerStrokeColor: '#fff',
            transparentCorners: false,
            cornerSize: 10,
            padding: 12,
            cornerStyle: 'circle'
        };

        if (shapeType === 'line') {
            commonProps.stroke = color;
            commonProps.strokeWidth = 6;
            commonProps.strokeUniform = true;
            commonProps.strokeLineCap = 'round';
            commonProps.strokeLineJoin = 'round';
        }

        const rectOrShape = new fabric.Path(pathCmds, commonProps);
        this.attachDistortControls(rectOrShape);

        this.fabricCanvas.add(rectOrShape);
        this.keepOverlaysOnTop();
        this.fabricCanvas.setActiveObject(rectOrShape);
        this.fabricCanvas.renderAll();
        this.saveUndoState();
    }

    updateSelectedShapeStyle({ color, opacity } = {}) {
        if (!this.fabricCanvas) return;
        const activeObjects = this.fabricCanvas.getActiveObjects();
        if (!activeObjects.length) return;

        let updated = false;
        activeObjects.forEach(obj => {
            if (this.isSystemObject(obj)) return;
            if (typeof color === 'string') {
                if (obj.shapeType === 'line') {
                    obj.set('stroke', color);
                } else {
                    obj.set('fill', color);
                }
                updated = true;
            }
            if (typeof opacity === 'number') {
                obj.set('opacity', opacity);
                updated = true;
            }
        });

        if (updated) {
            this.fabricCanvas.renderAll();
            this.scheduleUndoSave();
        }
    }

    onShapeSelect(callback) {
        if (!this.fabricCanvas || typeof callback !== 'function') return;
        const handleSelect = (e) => {
            const selected = e.selected || [];
            if (selected.length !== 1) return;
            const obj = selected[0];
            if (this.isSystemObject(obj)) return;
            const color = obj.shapeType === 'line' ? obj.stroke : obj.fill;
            const opacity = typeof obj.opacity === 'number' ? obj.opacity : 1;
            callback({ color, opacity });
        };
        this.fabricCanvas.on('selection:created', handleSelect);
        this.fabricCanvas.on('selection:updated', handleSelect);
    }

    exportBoxImage() {
        if (!this.fabricCanvas) return null;
        const { w, h } = this.getBoxDimensions();
        const offsetX = (CANVAS_SIZE - w) / 2;
        const offsetY = (CANVAS_SIZE - h) / 2;

        return this.fabricCanvas.toDataURL({
            left: offsetX, top: offsetY, width: w, height: h,
            format: 'png', quality: 1
        });
    }

    clearCanvas() {
        if (!this.fabricCanvas) return;
        const objects = this.fabricCanvas.getObjects();
        objects.forEach(obj => {
            if (!this.isSystemObject(obj)) {
                this.fabricCanvas.remove(obj);
            }
        });
        this.fabricCanvas.discardActiveObject();
        this.fabricCanvas.renderAll();
        this.saveUndoState();
    }

    getShapeData() {
        if (!this.fabricCanvas) return [];
        const { w, h } = this.getBoxDimensions();
        const offsetX = (CANVAS_SIZE - w) / 2;
        const offsetY = (CANVAS_SIZE - h) / 2;

        const objects = this.getUserShapes();
        return objects.map(obj => ({
            id: obj.id,
            type: obj.shapeType || obj.type,
            fill: obj.fill,
            left: obj.left - offsetX,
            top: obj.top - offsetY,
            scaleX: obj.scaleX || 1,
            scaleY: obj.scaleY || 1,
            angle: obj.angle || 0,
            width: obj.width * (obj.scaleX || 1),
            height: obj.height * (obj.scaleY || 1)
        }));
    }

    applyOptimization(optimizedShapes) {
        if (!this.fabricCanvas) return;
        const { w, h } = this.getBoxDimensions();
        const offsetX = (CANVAS_SIZE - w) / 2;
        const offsetY = (CANVAS_SIZE - h) / 2;

        const objects = this.fabricCanvas.getObjects();

        optimizedShapes.forEach(optShape => {
            const targetObj = objects.find(o => o.id === optShape.id);
            if (targetObj) {
                targetObj.animate({
                    left: optShape.left + offsetX,
                    top: optShape.top + offsetY,
                    scaleX: optShape.scaleX,
                    scaleY: optShape.scaleY,
                    angle: optShape.angle
                }, {
                    duration: 1000,
                    easing: fabric.util.ease.easeInOutQuad,
                    onChange: this.fabricCanvas.renderAll.bind(this.fabricCanvas)
                });
            }
        });
    }
}
