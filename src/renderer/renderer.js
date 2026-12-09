const svg = document.getElementById("drawing");
const drawingLayer = document.getElementById("drawingLayer");
const overlayLayer = document.getElementById("overlayLayer");
const $ = (id) => document.getElementById(id);

const state = {
  projectName: "Безымянный проект",
  units: "mm",
  tool: "select",
  zoom: 1,
  objects: [],
  selectedId: null,
  pendingPoint: null,
  nextId: 1,
  history: [],
  historyIndex: -1,
  drag: null,
  customVariables: {}
};

const NS = "http://www.w3.org/2000/svg";
const PX_PER_MM = 1.5;
const ORIGIN = { x: 90, y: 680 };

function mmToScreen(point) {
  return { x: ORIGIN.x + point.x * PX_PER_MM * state.zoom, y: ORIGIN.y - point.y * PX_PER_MM * state.zoom };
}
function screenToMm(clientX, clientY) {
  // Convert through the SVG's actual screen matrix. This remains accurate
  // with window resizing, side panels, HiDPI scaling and letterboxing.
  const pt = svg.createSVGPoint();
  pt.x = clientX; pt.y = clientY;
  const local = pt.matrixTransform(svg.getScreenCTM().inverse());
  return { x: round((local.x - ORIGIN.x) / (PX_PER_MM * state.zoom)),
           y: round((ORIGIN.y - local.y) / (PX_PER_MM * state.zoom)) };
}
function round(n) { return Math.round(n * 10) / 10; }
function makeSvg(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k,v]) => el.setAttribute(k, v));
  return el;
}
function setStatus(message) { $("statusMessage").textContent = message; }

function snapshot() {
  const data = JSON.stringify({objects:state.objects,nextId:state.nextId,customVariables:state.customVariables});
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push(data);
  if (state.history.length > 100) state.history.shift();
  state.historyIndex = state.history.length - 1;
  updateHistoryButtons();
}
function restoreHistory(index) {
  if (index < 0 || index >= state.history.length) return;
  state.historyIndex = index;
  const data = JSON.parse(state.history[index]);
  state.objects = data.objects;
  state.nextId = data.nextId;
  state.customVariables = data.customVariables || {};
  state.selectedId = null;
  render();
  updateHistoryButtons();
  setStatus("История изменений обновлена.");
}
function undo() { restoreHistory(state.historyIndex - 1); }
function redo() { restoreHistory(state.historyIndex + 1); }
function updateHistoryButtons() {
  $("undoAction").disabled = state.historyIndex <= 0;
  $("redoAction").disabled = state.historyIndex >= state.history.length - 1;
}
function addObject(obj) {
  obj.id = state.nextId++;
  state.objects.push(obj);
  snapshot();
  render();
  updateFormulaStatus();
  updateFormulaStatus();
  return obj;
}

function render() {
  drawingLayer.replaceChildren();
  overlayLayer.replaceChildren();

  for (const obj of state.objects) {
    const selected = obj.id === state.selectedId;
    if (obj.type === "polygon") {
      const points = obj.points.map(p => { const s = mmToScreen(p); return `${s.x},${s.y}`; }).join(" ");
      drawingLayer.append(makeSvg("polygon", {
        points, fill: selected ? "rgba(224,166,77,.18)" : "rgba(224,166,77,.10)",
        stroke: selected ? "#ffe0a2" : "#e4aa50", "stroke-width": selected ? 2.2 : 1.7,
        "vector-effect": "non-scaling-stroke"
      }));
      const center = obj.points.reduce((a,p)=>({x:a.x+p.x/obj.points.length,y:a.y+p.y/obj.points.length}),{x:0,y:0});
      const c = mmToScreen(center);
      const label = makeSvg("text",{x:c.x,y:c.y,"text-anchor":"middle",fill:"#eac17f","font-size":"12","font-weight":"600"});
      label.textContent = obj.name || "Деталь";
      drawingLayer.append(label);
    } else if (obj.type === "line") {
      const a=mmToScreen(obj.a), b=mmToScreen(obj.b);
      drawingLayer.append(makeSvg("line",{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:"#68a9d8","stroke-width":2,"vector-effect":"non-scaling-stroke"}));
    } else if (obj.type === "point") {
      const p=mmToScreen(obj);
      drawingLayer.append(makeSvg("circle",{cx:p.x,cy:p.y,r:4,fill:"#f18a83",stroke:"#171e28","stroke-width":1.5}));
    } else if (obj.type === "rect") {
      const a=mmToScreen(obj.a), b=mmToScreen(obj.b);
      drawingLayer.append(makeSvg("rect",{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y),fill:"none",stroke:selected?"#ffe0a2":"#68a9d8","stroke-width":2}));
    } else if (obj.type === "circle") {
      const c=mmToScreen(obj.c), edge=mmToScreen({x:obj.c.x+obj.r,y:obj.c.y});
      drawingLayer.append(makeSvg("circle",{cx:c.x,cy:c.y,r:Math.abs(edge.x-c.x),fill:"none",stroke:selected?"#ffe0a2":"#68a9d8","stroke-width":2}));
    } else if (obj.type === "polyline") {
      const points=obj.points.map(p=>{const q=mmToScreen(p);return `${q.x},${q.y}`}).join(" ");
      drawingLayer.append(makeSvg("polyline",{points,fill:"none",stroke:selected?"#ffe0a2":"#68a9d8","stroke-width":2}));
    } else if (obj.type === "dimension") {
      const a=mmToScreen(obj.a), b=mmToScreen(obj.b), mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      drawingLayer.append(makeSvg("line",{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:"#e7bd72","stroke-width":1.4}));
      const label=makeSvg("text",{x:mid.x+5,y:mid.y-7,fill:"#e7bd72","font-size":13});
      label.textContent=`${(distance(obj.a,obj.b)/10).toFixed(1)} см`; drawingLayer.append(label);
    }
  }
  $("zoomLabel").textContent = `${Math.round(state.zoom*100)}%`;
  updateSelection();
}

function updateSelection() {
  const obj = state.objects.find(o=>o.id===state.selectedId);
  if (!obj) { $("selectionInfo").textContent = "Объект не выбран"; return; }
  let description = `${obj.type} · ID ${obj.id}`;
  if (obj.type === "point") description += ` · X ${obj.x.toFixed(1)} мм · Y ${obj.y.toFixed(1)} мм`;
  if (obj.type === "line") description += ` · ${distance(obj.a,obj.b).toFixed(1)} мм`;
  if (obj.type === "polygon") description += ` · ${obj.name}`;
  if (obj.type === "circle") description += ` · R ${(obj.r/10).toFixed(1)} см`;
  if (obj.type === "rect") description += ` · ${Math.abs(obj.b.x-obj.a.x)/10} × ${Math.abs(obj.b.y-obj.a.y)/10} см`;
  $("selectionInfo").textContent = description;
}
function distance(a,b) { return window.GarmentGeometry.distance(a,b); }

function calculateFormulaVariables() {
  const raw = {
    w: $("waist").value,
    h: $("hip").value,
    l: $("length").value,
    e: $("hipEase").value
  };
  const vars = {};
  const baseKeys = { w: "waist", h: "hip", l: "length", e: "ease" };
  for (let pass = 0; pass < 30; pass++) {
    let changed = false;
    for (const [key, elementId] of Object.entries(baseKeys)) {
      if (Object.prototype.hasOwnProperty.call(vars, key)) continue;
      try {
        vars[key] = window.GarmentFormulas.evaluate(raw[key], vars);
        changed = true;
      } catch (_) {}
    }
    for (const [name, item] of Object.entries(state.customVariables)) {
      const key = name.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(vars, key)) continue;
      try {
        vars[key] = window.GarmentFormulas.evaluate(item.expression, vars);
        changed = true;
      } catch (_) {}
    }
    if (!changed) break;
  }
  return vars;
}

function readFormulaInput(elementId) {
  const vars = calculateFormulaVariables();
  const key = { waist: "w", hip: "h", length: "l", hipEase: "e" }[elementId];
  if (!key || !Object.prototype.hasOwnProperty.call(vars, key)) {
    throw new Error($("formulaStatus").textContent || "Формула содержит неизвестную переменную");
  }
  return vars[key];
}

function updateFormulaStatus() {
  try {
    const vars = calculateFormulaVariables();
    const required = ["w", "h", "l", "e"];
    const missing = required.filter(key => !Object.prototype.hasOwnProperty.call(vars, key));
    if (missing.length) throw new Error("Неизвестная переменная или циклическая формула");
    $("formulaStatus").textContent = `W=${vars.w.toFixed(2)} · H=${vars.h.toFixed(2)} · L=${vars.l.toFixed(2)} · E=${vars.e.toFixed(2)}`;
    $("formulaStatus").className = "formula-status valid";
  } catch (error) {
    $("formulaStatus").text = error.message;
    $("formulaStatus").textContent = error.message;
    $("formulaStatus").className = "formula-status invalid";
  }
  renderFormulaList();
}

function renderFormulaList() {
  if (!$("formulaList")) return;
  $("formulaList").replaceChildren();
  for (const [name, item] of Object.entries(state.customVariables)) {
    const row = document.createElement("div");
    row.className = "formula-list-row";
    const text = document.createElement("span");
    text.textContent = `${name} = ${item.expression}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.title = `Удалить ${name}`;
    remove.addEventListener("click", () => {
      delete state.customVariables[name];
      snapshot();
      updateFormulaStatus();
    });
    row.append(text, remove);
    $("formulaList").append(row);
  }
}

function hitTest(point) {
  const tolerance = 7 / (PX_PER_MM * state.zoom);
  for (let i=state.objects.length-1;i>=0;i--) {
    const obj=state.objects[i];
    if (obj.type==="point" && distance(point,obj)<=tolerance*1.5) return obj;
    if (obj.type==="line" && window.GarmentGeometry.pointToSegmentDistance(point,obj.a,obj.b)<=tolerance) return obj;
    if (obj.type==="polygon" || obj.type==="polyline") {
      if(obj.type==="polygon" && window.GarmentGeometry.polygonContains(point,obj.points)) return obj;
      const count=obj.type==="polygon"?obj.points.length:obj.points.length-1;
      for(let j=0;j<count;j++) if(window.GarmentGeometry.pointToSegmentDistance(point,obj.points[j],obj.points[(j+1)%obj.points.length])<=tolerance) return obj;
    }
    if(obj.type==="rect") {
      const minX=Math.min(obj.a.x,obj.b.x),maxX=Math.max(obj.a.x,obj.b.x),minY=Math.min(obj.a.y,obj.b.y),maxY=Math.max(obj.a.y,obj.b.y);
      if(point.x>=minX-tolerance && point.x<=maxX+tolerance && point.y>=minY-tolerance && point.y<=maxY+tolerance) return obj;
    }
    if(obj.type==="circle" && Math.abs(distance(point,obj.c)-obj.r)<=tolerance*2) return obj;
    if(obj.type==="dimension" && window.GarmentGeometry.pointToSegmentDistance(point,obj.a,obj.b)<=tolerance) return obj;
  }
  return null;
}
function pointerDown(event) {
  if (state.tool!=="select" && state.tool!=="move") return;
  const p=screenToMm(event.clientX,event.clientY);
  const obj=hitTest(p);
  state.selectedId=obj?.id ?? null;
  if(obj) {
    state.drag={id:obj.id,last:p,moved:false};
    svg.setPointerCapture?.(event.pointerId);
  }
  render();
}
function pointerMove(event) {
  if(!state.drag) return;
  const p=screenToMm(event.clientX,event.clientY);
  const dx=p.x-state.drag.last.x, dy=p.y-state.drag.last.y;
  if(Math.abs(dx)+Math.abs(dy)<0.001) return;
  const index=state.objects.findIndex(o=>o.id===state.drag.id);
  if(index<0) return;
  state.objects[index]=window.GarmentGeometry.translateObject(state.objects[index],dx,dy);
  state.drag.last=p; state.drag.moved=true; render();
}
function pointerUp() {
  if(state.drag?.moved) { snapshot(); setStatus("Объект перемещён."); }
  state.drag=null;
}

function buildSkirt() {
  let waist, hip, length, ease;
  try {
    waist = readFormulaInput("waist") * 10;
    hip = readFormulaInput("hip") * 10;
    length = readFormulaInput("length") * 10;
    ease = readFormulaInput("hipEase") * 10;
  } catch (error) {
    setStatus(`Ошибка формулы: ${error.message}`);
    return;
  }
  if (![waist,hip,length,ease].every(Number.isFinite) || waist<=0 || hip<=0 || length<=0 || hip<waist) {
    setStatus("Проверьте мерки: значения должны быть положительными, обхват бёдер не меньше талии.");
    return;
  }
  state.objects = [];
  state.selectedId = null;
  const quarterWaist = waist/4;
  const quarterHip = hip/4 + ease/4;
  const sideShift = (quarterHip-quarterWaist)*0.45;
  const gap = 45;
  const front = [
    {x:0,y:0},{x:quarterWaist,y:0},
    {x:quarterWaist+sideShift,y:length},
    {x:sideShift+quarterHip,y:length},{x:0,y:length}
  ];
  // Build two independent half-pattern panels; front and back are shown side by side.
  const backOffset = quarterHip + gap;
  const back = [
    {x:backOffset,y:0},{x:backOffset+quarterWaist,y:0},
    {x:backOffset+quarterWaist+sideShift,y:length},
    {x:backOffset+quarterHip,y:length},{x:backOffset,y:length}
  ];
  addObject({type:"polygon",name:"Передняя половинка",points:front,layer:"pattern"});
  addObject({type:"polygon",name:"Задняя половинка",points:back,layer:"pattern"});
  setStatus("Созданы две базовые детали юбки. Проверьте геометрию и методику перед использованием в производстве.");
  $("toolHint").textContent = "Базовая юбка построена. Выберите инструмент или экспортируйте чертёж.";
}


function clearAndBuild(objects, message) {
  state.objects=[]; state.selectedId=null;
  for(const obj of objects) addObject(obj);
  setStatus(message);
  $("toolHint").textContent="Базовая конструкция создана. Проверьте размеры и методику перед производственным использованием.";
}
function buildTrousers(){
  let hip, length;
  try { hip=readFormulaInput("hip")*10; length=readFormulaInput("length")*10; }
  catch(error){setStatus(`Ошибка формулы: ${error.message}`);return;}
  if(!(hip>0&&length>0)){setStatus("Проверьте мерки.");return;}
  const w=hip/4+25, knee=w*.72, hem=w*.62, crotch=hip/16+25;
  const front=[{x:0,y:0},{x:w,y:0},{x:w+8,y:length*.48},{x:knee,y:length*.52},{x:hem,y:length},{x:0,y:length*.98},{x:-5,y:length*.5},{x:0,y:0}];
  const back=front.map((p)=>({x:p.x+w+50+(p.y===0?crotch:0),y:p.y}));
  clearAndBuild([{type:"polygon",name:"Передняя половинка брюк (эскиз)",points:front,layer:"PATTERN"},{type:"polygon",name:"Задняя половинка брюк (эскиз)",points:back,layer:"PATTERN"}],"Создан эскиз основы брюк.");
}
function buildBodice(){
  let waist, hip;
  try { waist=readFormulaInput("waist")*10; hip=readFormulaInput("hip")*10; }
  catch(error){setStatus(`Ошибка формулы: ${error.message}`);return;}
  const w=Math.max(180,hip/4), h=Math.max(300,waist/2+180), arm=h*.32;
  const front=[{x:0,y:0},{x:w*.45,y:0},{x:w*.5,y:35},{x:w,y:arm},{x:w*.92,y:h},{x:0,y:h}];
  const back=front.map(p=>({x:p.x+w+45,y:p.y}));
  clearAndBuild([{type:"polygon",name:"Полочка лифа (эскиз)",points:front,layer:"PATTERN"},{type:"polygon",name:"Спинка лифа (эскиз)",points:back,layer:"PATTERN"}],"Создан эскиз основы лифа.");
}
function buildDress(){
  let hip, length, w;
  try { hip=readFormulaInput("hip")*10; length=readFormulaInput("length")*10+350; w=hip/4+20; }
  catch(error){setStatus(`Ошибка формулы: ${error.message}`);return;}
  const front=[{x:0,y:0},{x:w*.9,y:0},{x:w,y:350},{x:w+30,y:length},{x:-15,y:length},{x:0,y:350}];
  const back=front.map(p=>({x:p.x+w+55,y:p.y}));
  clearAndBuild([{type:"polygon",name:"Перед платья (эскиз)",points:front,layer:"PATTERN"},{type:"polygon",name:"Спинка платья (эскиз)",points:back,layer:"PATTERN"}],"Создан эскиз основы платья.");
}
function toDxf() {
  const lines = ["0","SECTION","2","HEADER","9","$ACADVER","1","AC1009","9","$INSUNITS","70","4","0","ENDSEC","0","SECTION","2","ENTITIES"];
  for (const obj of state.objects) {
    if (obj.type === "polygon") {
      lines.push("0","POLYLINE","8",obj.layer || "PATTERN","66","1","70","1");
      for (const p of obj.points) {
        lines.push("0","VERTEX","8",obj.layer || "PATTERN","10",p.x.toFixed(3),"20",p.y.toFixed(3),"30","0");
      }
      lines.push("0","SEQEND");
    } else if (obj.type === "line") {
      lines.push("0","LINE","8","CONSTRUCTION","10",obj.a.x.toFixed(3),"20",obj.a.y.toFixed(3),"30","0","11",obj.b.x.toFixed(3),"21",obj.b.y.toFixed(3),"31","0");
    } else if (obj.type === "point") {
      lines.push("0","POINT","8","POINTS","10",obj.x.toFixed(3),"20",obj.y.toFixed(3),"30","0");
    } else if (obj.type === "rect") {
      lines.push("0","LWPOLYLINE","8",obj.layer||"CONSTRUCTION","90","4","70","1",
        "10",obj.a.x,"20",obj.a.y,"10",obj.b.x,"20",obj.a.y,
        "10",obj.b.x,"20",obj.b.y,"10",obj.a.x,"20",obj.b.y);
    } else if (obj.type === "circle") {
      lines.push("0","CIRCLE","8",obj.layer||"CONSTRUCTION","10",obj.c.x,"20",obj.c.y,"30","0","40",obj.r);
    } else if (obj.type === "polyline") {
      lines.push("0","LWPOLYLINE","8",obj.layer||"CONSTRUCTION","90",String(obj.points.length),"70","0");
      for(const pt of obj.points) lines.push("10",pt.x.toFixed(3),"20",pt.y.toFixed(3));
    } else if (obj.type === "dimension") {
      lines.push("0","LINE","8","DIMENSIONS","10",obj.a.x,"20",obj.a.y,"30","0","11",obj.b.x,"21",obj.b.y,"31","0");
    }
  }
  lines.push("0","ENDSEC","0","EOF");
  return lines.join("\r\n");
}

function toSvgDocument() {
  const shapes = state.objects.map(obj => {
    if (obj.type === "polygon") {
      const pts = obj.points.map(p=>`${p.x},${-p.y}`).join(" ");
      return `<polygon points="${pts}" fill="none" stroke="#111111" stroke-width="0.5"/>`;
    }
    if (obj.type === "line") return `<line x1="${obj.a.x}" y1="${-obj.a.y}" x2="${obj.b.x}" y2="${-obj.b.y}" stroke="#111"/>`;
    if (obj.type === "point") return `<circle cx="${obj.x}" cy="${-obj.y}" r="1.5" fill="#111"/>`;
    if (obj.type === "rect") return `<rect x="${Math.min(obj.a.x,obj.b.x)}" y="${-Math.max(obj.a.y,obj.b.y)}" width="${Math.abs(obj.b.x-obj.a.x)}" height="${Math.abs(obj.b.y-obj.a.y)}" fill="none" stroke="#111"/>`;
    if (obj.type === "circle") return `<circle cx="${obj.c.x}" cy="${-obj.c.y}" r="${obj.r}" fill="none" stroke="#111"/>`;
    if (obj.type === "polyline") return `<polyline points="${obj.points.map(p=>p.x+','+-p.y).join(' ')}" fill="none" stroke="#111"/>`;
    if (obj.type === "dimension") return `<line x1="${obj.a.x}" y1="${-obj.a.y}" x2="${obj.b.x}" y2="${-obj.b.y}" stroke="#111"/>`;
    return "";
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="1000mm" height="700mm" viewBox="-20 -500 1000 700">\n${shapes}\n</svg>`;
}

function serializeProject() {
  return JSON.stringify({
    format:"GarmentCAD",version:2,projectName:state.projectName,units:"mm",
    objects:state.objects,nextId:state.nextId,customVariables:state.customVariables,
    formulaInputs:{waist:$("waist").value,hip:$("hip").value,length:$("length").value,ease:$("hipEase").value}
  },null,2);
}
function loadProject(data) {
  if (!data || data.format!=="GarmentCAD" || !Array.isArray(data.objects)) throw new Error("Неподдерживаемый формат проекта");
  state.projectName = data.projectName || "Безымянный проект";
  state.objects = data.objects;
  state.nextId = data.nextId || (Math.max(0,...data.objects.map(o=>o.id||0))+1);
  state.customVariables = data.customVariables || {};
  if (data.formulaInputs) {
    $("waist").value = data.formulaInputs.waist ?? "72";
    $("hip").value = data.formulaInputs.hip ?? "96";
    $("length").value = data.formulaInputs.length ?? "60";
    $("hipEase").value = data.formulaInputs.ease ?? "2";
  }
  state.selectedId = null;
  state.history=[]; state.historyIndex=-1; snapshot();
  $("documentTitle").textContent = state.projectName;
  render();
}

document.querySelectorAll(".tool[data-tool]").forEach(button => button.addEventListener("click",()=>{
  state.tool=button.dataset.tool;
  document.querySelectorAll(".tool[data-tool]").forEach(b=>b.classList.toggle("active",b===button));
  $("toolHint").textContent = ({point:"Нажмите на поле, чтобы добавить точку.",line:"Два клика задают начало и конец линии.",measure:"Выберите две точки для измерения.",dimension:"Два клика создают размерную линию.",rectangle:"Укажите два противоположных угла.",circle:"Укажите центр, затем радиус.",polyline:"Добавляйте вершины; Enter завершает ломаную.",move:"Перетаскивайте объект мышью.",select:"Выберите объект на рабочем поле."})[state.tool] || "Инструмент активен.";
}));

svg.addEventListener("pointerdown", pointerDown);
svg.addEventListener("pointermove", pointerMove);
svg.addEventListener("pointerup", pointerUp);
svg.addEventListener("pointercancel", pointerUp);

svg.addEventListener("click",event=>{
  if (state.drag?.moved) return;
  const p=screenToMm(event.clientX,event.clientY);
  if (state.tool==="point") {
    const obj=addObject({type:"point",x:p.x,y:p.y,layer:"POINTS"});
    state.selectedId=obj.id; render(); setStatus(`Точка добавлена: X ${p.x} мм, Y ${p.y} мм`);
  } else if (state.tool==="line") {
    if (!state.pendingPoint) { state.pendingPoint=p; setStatus("Начальная точка линии задана. Укажите конец."); }
    else { addObject({type:"line",a:state.pendingPoint,b:p}); state.pendingPoint=null; setStatus("Линия создана."); }
  } else if (state.tool==="measure" || state.tool==="dimension") {
    if (!state.pendingPoint) { state.pendingPoint=p; setStatus("Первая точка выбрана. Укажите вторую."); }
    else {
      const a=state.pendingPoint; const d=distance(a,p);
      if(state.tool==="dimension") addObject({type:"dimension",a,b:p,layer:"DIMENSIONS"});
      setStatus(`Расстояние: ${(d/10).toFixed(2)} см`); state.pendingPoint=null;
    }
  } else if (state.tool==="rectangle") {
    if(!state.pendingPoint){state.pendingPoint=p;setStatus("Укажите противоположный угол прямоугольника.");}
    else {addObject({type:"rect",a:state.pendingPoint,b:p,layer:"CONSTRUCTION"});state.pendingPoint=null;setStatus("Прямоугольник создан.");}
  } else if (state.tool==="circle") {
    if(!state.pendingPoint){state.pendingPoint=p;setStatus("Укажите точку на окружности для задания радиуса.");}
    else {addObject({type:"circle",c:state.pendingPoint,r:distance(state.pendingPoint,p),layer:"CONSTRUCTION"});state.pendingPoint=null;setStatus("Окружность создана.");}
  } else if (state.tool==="polyline") {
    if(!state.pendingPoints) state.pendingPoints=[];
    state.pendingPoints.push(p);
    setStatus(`Точек ломаной: ${state.pendingPoints.length}. Enter — завершить.`);
  } else if (state.tool==="select" || state.tool==="move") {
    state.selectedId=hitTest(p)?.id ?? null; render();
  }
});

svg.addEventListener("pointermove",event=>{
  const p=screenToMm(event.clientX,event.clientY);
  $("cursorPosition").textContent=`X: ${(p.x/10).toFixed(1)} см · Y: ${(p.y/10).toFixed(1)} см`;
});
svg.addEventListener("wheel",event=>{
  event.preventDefault();
  state.zoom=Math.min(2.5,Math.max(.35,state.zoom+(event.deltaY<0?.1:-.1)));
  render();
},{passive:false});

$("undoAction").addEventListener("click",undo);
$("redoAction").addEventListener("click",redo);
document.addEventListener("keydown",event=>{
  const mod=event.ctrlKey||event.metaKey;
  if(mod && event.key.toLowerCase()==="z"){event.preventDefault();undo();}
  else if(mod && (event.key.toLowerCase()==="y" || (event.shiftKey && event.key.toLowerCase()==="z"))){event.preventDefault();redo();}
  else if(event.key==="Enter" && state.tool==="polyline" && state.pendingPoints?.length>=2){
    addObject({type:"polyline",points:[...state.pendingPoints],layer:"CONSTRUCTION"});
    state.pendingPoints=null;
    setStatus("Ломаная создана.");
  }
  else if((event.key==="Delete" || event.key==="Backspace") && state.selectedId!==null){
    state.objects=state.objects.filter(o=>o.id!==state.selectedId);
    state.selectedId=null;snapshot();render();setStatus("Объект удалён.");
  } else if(event.key==="Escape"){state.pendingPoint=null;state.pendingPoints=null;setStatus("Текущая операция отменена.");}
});
$("buildSkirt").addEventListener("click",buildSkirt);
$("buildTrousers").addEventListener("click",buildTrousers);
$("buildBodice").addEventListener("click",buildBodice);
$("buildDress").addEventListener("click",buildDress);
$("openSkirt").addEventListener("click",buildSkirt);
$("clearDrawing").addEventListener("click",()=>{state.objects=[];state.selectedId=null;snapshot();render();setStatus("Рабочее поле очищено.");});
$("zoomIn").addEventListener("click",()=>{state.zoom=Math.min(2.5,state.zoom+.1);render();});
$("zoomOut").addEventListener("click",()=>{state.zoom=Math.max(.35,state.zoom-.1);render();});
$("fitView").addEventListener("click",()=>{state.zoom=1;render();});
$("newProject").addEventListener("click",()=>{state.objects=[];state.projectName="Безымянный проект";state.nextId=1;state.selectedId=null;state.history=[];state.historyIndex=-1;snapshot();$("documentTitle").textContent=state.projectName;render();setStatus("Создан новый проект.");});
$("saveProject").addEventListener("click",async()=>{
  const result=await window.garmentCAD.saveText({content:serializeProject(),defaultPath:"garment-project.gcd",filters:[{name:"Garment CAD",extensions:["gcd"]}]});
  if(!result.canceled)setStatus(`Проект сохранён: ${result.filePath}`);
});
$("openProject").addEventListener("click",async()=>{
  try { const result=await window.garmentCAD.openText([{name:"Garment CAD",extensions:["gcd","json"]}]); if(!result.canceled){loadProject(JSON.parse(result.content));setStatus(`Открыт файл: ${result.filePath}`);} }
  catch(error){setStatus(`Ошибка открытия: ${error.message}`);}
});
$("exportDxf").addEventListener("click",async()=>{
  if(!state.objects.length){setStatus("Сначала создайте чертёж.");return;}
  const result=await window.garmentCAD.saveText({content:toDxf(),defaultPath:"skirt-pattern.dxf",filters:[{name:"AutoCAD DXF",extensions:["dxf"]}]});
  if(!result.canceled)setStatus(`DXF экспортирован: ${result.filePath}`);
});
$("exportSvg").addEventListener("click",async()=>{
  if(!state.objects.length){setStatus("Сначала создайте чертёж.");return;}
  const result=await window.garmentCAD.saveText({content:toSvgDocument(),defaultPath:"skirt-pattern.svg",filters:[{name:"SVG",extensions:["svg"]}]});
  if(!result.canceled)setStatus(`SVG экспортирован: ${result.filePath}`);
});

document.querySelectorAll("[data-formula-var]").forEach(input => {
  input.addEventListener("input", updateFormulaStatus);
});
$("addFormula").addEventListener("click", () => {
  const name = $("formulaName").value.trim();
  const expression = $("formulaExpression").value.trim();
  if (!/^[A-Za-zА-Яа-я_][A-Za-zА-Яа-я0-9_]*$/.test(name)) {
    setStatus("Имя переменной должно начинаться с буквы или подчёркивания.");
    return;
  }
  if (!expression) {
    setStatus("Введите выражение формулы.");
    return;
  }
  try {
    const vars = calculateFormulaVariables();
    vars[name.toLowerCase()] = window.GarmentFormulas.evaluate(expression, vars);
    state.customVariables[name] = { expression };
    snapshot();
    $("formulaName").value = "";
    $("formulaExpression").value = "";
    updateFormulaStatus();
    setStatus(`Добавлена переменная ${name}.`);
  } catch (error) {
    setStatus(`Ошибка формулы: ${error.message}`);
  }
});

snapshot();
render();
