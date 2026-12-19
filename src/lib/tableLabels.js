// Copy table header text into each cell as data-label.
// The phone layout turns tables into cards, and the cards need the labels.
function labelTables() {
  document.querySelectorAll('table.table, table.rc-table').forEach((table) => {
    const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    if (!heads.length) return;
    table.querySelectorAll('tbody tr').forEach((row) => {
      let i = 0;
      [...row.children].forEach((cell) => {
        const span = Number(cell.getAttribute('colspan') || 1);
        const label = heads[i] || '';
        if (span === 1 && label && !cell.hasAttribute('data-label')) {
          cell.setAttribute('data-label', label);
        }
        i += span;
      });
    });
  });
}

export function startTableLabels() {
  labelTables();
  const observer = new MutationObserver(() => labelTables());
  observer.observe(document.body, { childList: true, subtree: true });
}
