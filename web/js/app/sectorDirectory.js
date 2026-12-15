/**
 * Sector names by id, loaded once per sign-in. Reports often have a sector instead of GPS,
 * and the list shows the name. Loading fails quietly: the id is shown instead.
 */
export function createSectorDirectory(api) {
  let names = new Map();
  let loading = null;
  return {
    load() {
      loading ??= api.sectors()
        .then((r) => { names = new Map(r.items.map((s) => [s.id, s.name])); })
        .catch(() => {});
      return loading;
    },
    name: (sectorId) => (sectorId ? names.get(sectorId) ?? sectorId : ''),
    reset() {
      names = new Map();
      loading = null;
    },
  };
}
