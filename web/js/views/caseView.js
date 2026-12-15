import { mount } from '../ui/html.js';
import { message } from '../ui/components.js';
import { availableActions, explainError } from '../domain/caseRules.js';
import { casePage } from './caseTemplates.js';

/**
 * Case page: details, review actions (assign, mark duplicate, dismiss, record outcome), photos, history.
 * Dependencies: root element, api, sectors directory. Links to other cases are plain #/ links.
 */
export function createCaseView({ root, api, sectors }) {
  let current = null; // the case as last loaded; its version goes with every change

  async function show({ params }, notice = null) {
    mount(root, message('Loading case…'));
    try {
      const c = await api.getIncident(params.id);
      const actions = availableActions(c);
      // Only fetch what the visible actions need, and fetch it in parallel (one 3G round trip, not three).
      const [rangers, duplicates] = await Promise.all([
        actions.assign ? api.rangers().then((r) => r.items) : [],
        actions.markDuplicate ? api.possibleDuplicates(c.id).then((r) => r.items) : [],
        sectors.load(),
      ]);
      current = c;
      mount(root, casePage({ c, actions, rangers, duplicates, sectorName: sectors.name, notice }));
      bind();
    } catch (err) {
      mount(root, message(err.status === 404 ? 'This case does not exist or is not at your post.' : err.message, 'error'));
    }
  }

  // Runs one review action. On success or on a version conflict, reload the case so the page is current.
  async function run(change, button, successText) {
    const buttons = root.querySelectorAll('.actions button');
    buttons.forEach((b) => { b.disabled = true; });
    if (button) button.textContent = 'Saving…';
    try {
      await change();
      await show({ params: { id: current.id } }, { text: successText, kind: 'success' });
    } catch (err) {
      if (err.code === 'VERSION_CONFLICT' || err.code === 'INVALID_TRANSITION') {
        await show({ params: { id: current.id } }, { text: explainError(err), kind: 'error' });
      } else {
        mount(root.querySelector('#case-message'), message(explainError(err), 'error'));
        buttons.forEach((b) => { b.disabled = false; });
        if (button) button.textContent = button.dataset.label ?? button.textContent;
      }
    }
  }

  function bind() {
    root.querySelectorAll('.actions button').forEach((b) => { b.dataset.label = b.textContent; });

    root.querySelector('form[data-action=assign]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const select = e.target.elements.rangerId;
      const name = select.options[select.selectedIndex].text;
      run(() => api.assign(current.id, select.value, current.version), e.submitter, `Assigned to ${name}.`);
    });

    root.querySelectorAll('[data-action=duplicate]').forEach((b) => b.addEventListener('click', () => {
      run(() => api.markDuplicate(current.id, b.dataset.original, current.version), b, 'Marked as a duplicate.');
    }));

    root.querySelectorAll('form[data-action=close]').forEach((form) => form.addEventListener('submit', (e) => {
      e.preventDefault();
      const outcome = e.submitter?.dataset.outcome ?? form.dataset.outcome;
      const note = new FormData(form).get('note');
      run(() => api.close(current.id, outcome, note, current.version), e.submitter, 'Case closed.');
    }));

    root.querySelector('[data-action=photos]')?.addEventListener('click', (e) => loadPhotos(e.target));
  }

  // Photos are private (need the token), so they are fetched as blobs, not plain <img src>.
  async function loadPhotos(button) {
    const box = button.parentElement;
    button.disabled = true;
    button.textContent = 'Loading…';
    let failed = 0;
    for (const p of current.photos) {
      try {
        const img = document.createElement('img');
        img.src = URL.createObjectURL(await api.photo(current.id, p.id));
        img.alt = `Photo attached to case ${current.id}`;
        box.appendChild(img);
      } catch {
        failed += 1;
      }
    }
    button.remove();
    box.querySelector('.muted')?.remove();
    if (failed) box.insertAdjacentText('beforeend', `${failed} photo(s) could not be loaded.`);
  }

  return { show: (ctx) => show(ctx) };
}
