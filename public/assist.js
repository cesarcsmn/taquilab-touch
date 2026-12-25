'use strict';

// Suggestions remain temporary until explicitly accepted into an empty drawing.
const filled = new Set();
let preview = false, selectedParts = new Set();
function ink(p) { return !!p?.actions?.some(a => a.type === 'pen' && a.points?.length); }
function countProject(p) {
  if (getCell(p?.id)) {
    if (ink(p)) filled.add(p.id); else filled.delete(p.id);
  }
}
function assistLocked() {
  return !project || !drafts[activeId] || project.actions.length > 0 ||
    (!!project.base && !project.baseHidden) || !TouchStore.writable || interactionBusy;
}
function proposal() {
  const r = drafts[activeId], g = currentGuide();
  if (!r || !g) return [];
  const angle = (g.rotation || 0) * Math.PI / 180;
  return r[1].flatMap((part, i) => {
    if (!selectedParts.has(i)) return [];
    // Draft coordinates use the crop's rotated axes: x=v, y=-u.
    const points = part.map(([u, v]) => {
      const x = v * g.scale * (g.flipX ? -1 : 1), y = -u * g.scale * (g.flipY ? -1 : 1);
      return { x: round(g.x + x * Math.cos(angle) - y * Math.sin(angle), 3),
        y: round(g.y + x * Math.sin(angle) + y * Math.cos(angle), 3), p: .5 };
    });
    return [{ type: 'pen', width: Number($('assistWidth').value), smooth: 0, pressure: false,
      origin: 'assist-0.7', points, rawPoints: points.map(p => ({ ...p })) }];
  });
}
function paintPreview() {
  if (!preview || assistLocked()) return;
  ctx.save();ctx.lineCap = ctx.lineJoin = 'round';ctx.strokeStyle = '#cc5419';ctx.globalAlpha = .82;
  for (const a of proposal()) { ctx.lineWidth = a.width;smoothCanvasPath(ctx, a.points);ctx.stroke(); }
  ctx.restore();
}
function assistUI() {
  const locked = assistLocked();
  if (locked) preview = false;
  $('meter').value = filled.size;
  $('totalDone').textContent = `${filled.size} de 771 com traço · ${771 - filled.size} pendentes`;
  $('tryIt').disabled = locked;
  $('tryIt').textContent = preview ? 'Ocultar prévia' : 'Sugerir traço';
  $('review').hidden = !preview;
  $('acceptIt').disabled = locked || !preview || !selectedParts.size;
  $('tip').textContent = locked ? 'Desenho preservado. Selecione uma pendência vazia para receber sugestões.' : preview ?
    'Compare o laranja com o recorte azul. Confira trechos, laços e sentido antes de aceitar.' :
    'A prévia só entra no desenho ao aceitar. A ordem e a direção dos trechos são estimativas.';
}
function beginPreview() {
  if (assistLocked() || activePointer !== null) return;
  preview = !preview;
  if (preview) {
    const [width, parts] = drafts[activeId];
    $('assistWidth').value = clamp(width, 1, 22);
    selectedParts = new Set(parts.map((_, i) => i));
    $('parts').innerHTML = parts.map((_, i) => `<label><input type="checkbox" checked value="${i}"> Trecho ${i + 1}</label>`).join('');
  }
  assistUI();drawScene();
}
function acceptProposal() {
  if (!preview || assistLocked() || activePointer !== null || !selectedParts.size) return;
  const addition = proposal();
  if (!addition.length) return;
  pushUndo();project.actions.push(...addition);preview = false;
  autoSave();drawScene();renderLibrary();status('Sugestão aceita. Você pode editar, desfazer e refazer.');
}
async function nextAssistedPending() {
  if (!project || interactionBusy) return;
  await flushSave();
  const start = SC_CELLS.findIndex(c => c[0] === activeId);
  for (let n = 1; n <= SC_CELLS.length; n++) {
    const id = SC_CELLS[(start + n) % SC_CELLS.length][0];
    if (!filled.has(id) && id !== activeId) { await chooseProject(id);return; }
  }
  status('Todas as 771 referências têm traço registrado.');
}
function setupAssist() {
  $('tryIt').onclick = beginPreview;
  $('acceptIt').onclick = acceptProposal;
  $('nextOne').onclick = nextAssistedPending;
  $('parts').onchange = e => {
    if (!e.target.matches('input[type=checkbox]')) return;
    selectedParts[e.target.checked ? 'add' : 'delete'](Number(e.target.value));assistUI();drawScene();
  };
  $('assistWidth').oninput = drawScene;
}
