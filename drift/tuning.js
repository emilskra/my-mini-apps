(() => {
  'use strict';
  const { TUNING_PARAMETERS, DEFAULT_TUNING, normalizeTuning } = window.DriftPhysics;
  const STORAGE_KEY = 'sideways.drift-setup.v1';

  function create({ onToggle, onMessage, onTextFocus }) {
    const panel = document.getElementById('tuning-panel');
    const toggle = document.getElementById('tune-toggle');
    const controls = document.getElementById('tuning-controls');
    const exportText = document.getElementById('tuning-export');
    const saveStatus = document.getElementById('tuning-save-status');
    const undoButton = document.getElementById('undo-tuning');
    const fields = new Map();
    let values = { ...DEFAULT_TUNING }, previous = null, storageAvailable = true;

    let saved;
    try { saved = localStorage.getItem(STORAGE_KEY); }
    catch { storageAvailable = false; }
    if (saved) {
      try {
        const setup = JSON.parse(saved);
        if (setup.game === 'Sideways' && setup.version === 1) values = normalizeTuning(setup.parameters);
      } catch { /* An unreadable saved setup falls back to the original car. */ }
    }

    function serialize() {
      return JSON.stringify({ game: 'Sideways', version: 1, parameters: values }, null, 2);
    }
    function updateSummary() {
      exportText.value = serialize();
      const original = TUNING_PARAMETERS.every(p => values[p.key] === DEFAULT_TUNING[p.key]);
      saveStatus.textContent = `${original ? 'Original' : 'Custom'} setup · ${storageAvailable ? 'saved in this browser' : 'this visit only; copy to keep'}`;
      undoButton.hidden = !previous;
    }
    function save() {
      try { localStorage.setItem(STORAGE_KEY, serialize()); storageAvailable = true; }
      catch { storageAvailable = false; }
      updateSummary();
    }
    function refreshFields() {
      for (const p of TUNING_PARAMETERS) {
        const { range, number, row } = fields.get(p.key);
        range.value = values[p.key];
        number.value = values[p.key].toFixed(2);
        range.setAttribute('aria-valuetext', `${values[p.key].toFixed(2)}${p.unit || ''}`);
        range.style.setProperty('--fill', `${(values[p.key] - p.min) / (p.max - p.min) * 100}%`);
        row.classList.toggle('modified', values[p.key] !== DEFAULT_TUNING[p.key]);
      }
    }
    function change(p, source, commit) {
      const raw = source.value.trim();
      const candidate = raw === '' ? NaN : Number(raw);
      // Let an unfinished numeric entry remain editable without feeding it to the car.
      if (!commit && (!Number.isFinite(candidate) || candidate < p.min || candidate > p.max)) return;
      if (Number.isFinite(candidate)) {
        values = normalizeTuning({ ...values, [p.key]: candidate });
        previous = null;
        save();
      }
      const typedText = source.value;
      refreshFields();
      if (!commit && source.type === 'number') source.value = typedText;
    }

    let currentGroup;
    for (const p of TUNING_PARAMETERS) {
      if (!currentGroup || currentGroup.dataset.group !== p.group) {
        currentGroup = document.createElement('details');
        currentGroup.className = 'tuning-group';
        currentGroup.dataset.group = p.group;
        currentGroup.open = p.group === 'Tires & sliding' || p.group === 'Steering';
        const summary = document.createElement('summary');
        summary.textContent = p.group;
        currentGroup.append(summary);
        controls.append(currentGroup);
      }
      const row = document.createElement('div');
      row.className = 'tuning-row';
      const labelRow = document.createElement('div');
      labelRow.className = 'tuning-label';
      const label = document.createElement('label');
      label.htmlFor = `tune-${p.key}`;
      label.textContent = p.label;
      const numberBox = document.createElement('span');
      numberBox.className = 'tuning-number';
      const number = document.createElement('input');
      number.type = 'number';
      number.inputMode = 'decimal';
      number.id = `tune-${p.key}-value`;
      number.setAttribute('aria-label', `${p.label} value`);
      numberBox.append(number);
      if (p.unit) { const unit = document.createElement('span'); unit.textContent = p.unit; numberBox.append(unit); }
      labelRow.append(label, numberBox);
      const range = document.createElement('input');
      range.type = 'range';
      range.id = `tune-${p.key}`;
      const hint = document.createElement('p');
      hint.id = `tune-${p.key}-hint`;
      hint.textContent = p.hint;
      for (const input of [range, number]) {
        input.min = p.min; input.max = p.max; input.step = p.step;
        input.setAttribute('aria-describedby', hint.id);
        input.addEventListener('input', () => change(p, input, false));
        input.addEventListener('change', () => change(p, input, true));
      }
      row.append(labelRow, range, hint);
      currentGroup.append(row);
      fields.set(p.key, { range, number, row });
    }

    function setOpen(open) {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      document.getElementById('playground').classList.toggle('tuning-open', open);
      onToggle(open);
    }
    toggle.addEventListener('click', () => setOpen(panel.hidden));
    for (const id of ['close-tuning', 'drive-tuning']) {
      document.getElementById(id).addEventListener('click', () => setOpen(false));
    }
    panel.addEventListener('focusin', event => {
      if (event.target.matches('input[type=number],textarea')) onTextFocus();
    });
    document.getElementById('copy-tuning').addEventListener('click', async () => {
      // Capture at click time; later slider edits must not change an in-flight copy.
      const text = serialize();
      try {
        await navigator.clipboard.writeText(text);
        onMessage('Setup copied. Send it when the handling feels right.');
      } catch {
        const details = document.getElementById('tuning-share');
        details.open = true;
        exportText.value = text;
        exportText.focus();
        exportText.select();
        details.scrollIntoView({ block: 'nearest' });
        onMessage('Select and copy the setup text below.');
      }
    });
    document.getElementById('reset-tuning').addEventListener('click', () => {
      if (TUNING_PARAMETERS.every(p => values[p.key] === DEFAULT_TUNING[p.key])) return;
      previous = { ...values };
      values = { ...DEFAULT_TUNING };
      refreshFields(); save();
      onMessage('Original handling restored. You can undo this below.');
    });
    undoButton.addEventListener('click', () => {
      if (!previous) return;
      values = previous; previous = null;
      refreshFields(); save();
      onMessage('Your custom setup is back.');
    });
    refreshFields(); updateSummary();
    return {
      get values() { return values; },
      get open() { return !panel.hidden; },
      toggle() { setOpen(panel.hidden); },
      updateSlip(slip) {
        if (!panel.hidden) document.getElementById('tuning-slip').textContent = `${Math.round(Math.abs(slip) * 180 / Math.PI)}°`;
      }
    };
  }
  window.DriftTuner = { create };
})();
