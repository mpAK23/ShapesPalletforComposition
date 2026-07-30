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
    }

    init() {
        this.fabricCanvas = new fabric.Canvas(this.canvasId, {
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            preserveObjectStacking: true,
            selection: true,
            fireRightClick: true,
            stopContextMenu: true,
        });

        // Keydown for delete
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Delete' || e.key === 'Backspace') {
                const activeObjects = this.fabricCanvas.getActiveObjects();
                if (activeObjects.length) {
                    activeObjects.forEach(obj => {
                        if (obj.id !== 'boxBorder' && obj.id !== 'bgRect' && obj.id !== 'gridLine') {
                            this.fabricCanvas.remove(obj);
                        }
                    });
                    this.fabricCanvas.discardActiveObject();
                    this.fabricCanvas.renderAll();
                }
            }
        });

        // Context Menu
        this.fabricCanvas.on('mouse:down', (options) => {
            if ((options.button === 3 || (options.e && options.e.button === 2)) && options.target) {
                if (options.target.id === 'boxBorder' || options.target.id === 'bgRect' || options.target.id === 'gridLine') {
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
                this.fabricCanvas.renderAll();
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
            }
            this.hideContextMenu();
        });

        this.ctxDelete.addEventListener('click', () => {
            if (this.activeContextTarget) {
                this.fabricCanvas.remove(this.activeContextTarget);
                this.fabricCanvas.discardActiveObject();
                this.fabricCanvas.renderAll();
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
            if (obj.id === 'bgRect' || obj.id === 'boxBorder' || obj.id === 'gridLine') {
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
        this.fabricCanvas.renderAll();
    }

    addShape(shapeType, color) {
        if (!this.fabricCanvas) return;

        const { w, h } = this.getBoxDimensions();
        const offsetX = (CANVAS_SIZE - w) / 2;
        const offsetY = (CANVAS_SIZE - h) / 2;

        let rectOrShape;
        const shapeId = `shape_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const commonProps = {
            id: shapeId,
            shapeType: shapeType,
            left: offsetX + 50, top: offsetY + 50,
            fill: color,
            cornerColor: '#2563eb', cornerStrokeColor: '#fff',
            transparentCorners: false, cornerSize: 10, padding: 5, cornerStyle: 'circle'
        };

        switch (shapeType) {
            case 'square':
                rectOrShape = new fabric.Rect({ ...commonProps, width: 100, height: 100 });
                break;
            case 'circle':
                rectOrShape = new fabric.Circle({ ...commonProps, radius: 50 });
                break;
            case 'line':
                rectOrShape = new fabric.Path('M 0 50 Q 50 10 100 50', {
                    ...commonProps, fill: 'transparent', stroke: color,
                    strokeWidth: 6, strokeUniform: true, strokeLineCap: 'round', strokeLineJoin: 'round'
                });
                break;
            case 'star':
                const starPoints = [
                    { x: 50, y: 0 }, { x: 61, y: 35 }, { x: 98, y: 35 },
                    { x: 68, y: 57 }, { x: 79, y: 91 }, { x: 50, y: 70 },
                    { x: 21, y: 91 }, { x: 32, y: 57 }, { x: 2, y: 35 },
                    { x: 39, y: 35 }
                ];
                rectOrShape = new fabric.Polygon(starPoints, { ...commonProps });
                break;
            case 'triangle':
                rectOrShape = new fabric.Triangle({ ...commonProps, width: 100, height: 100 });
                break;
            case 'trapezoid':
                const trapPoints = [{ x: 25, y: 0 }, { x: 75, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
                rectOrShape = new fabric.Polygon(trapPoints, { ...commonProps });
                break;
            default:
                rectOrShape = new fabric.Rect({ ...commonProps, width: 100, height: 100 });
        }

        rectOrShape.setControlsVisibility({
            mt: true, mb: true, ml: true, mr: true,
            bl: true, br: true, tl: true, tr: true, mtr: true
        });

        this.fabricCanvas.add(rectOrShape);
        this.fabricCanvas.setActiveObject(rectOrShape);
        this.fabricCanvas.renderAll();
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
            if (obj.id !== 'bgRect' && obj.id !== 'boxBorder' && obj.id !== 'gridLine') {
                this.fabricCanvas.remove(obj);
            }
        });
        this.fabricCanvas.discardActiveObject();
        this.fabricCanvas.renderAll();
    }

    getShapeData() {
        if (!this.fabricCanvas) return [];
        const { w, h } = this.getBoxDimensions();
        const offsetX = (CANVAS_SIZE - w) / 2;
        const offsetY = (CANVAS_SIZE - h) / 2;

        const objects = this.fabricCanvas.getObjects().filter(o => o.id !== 'bgRect' && o.id !== 'boxBorder' && o.id !== 'gridLine');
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
