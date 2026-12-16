// "Más tableros" en grupos (2026-11-17): orden de grupos y Monthly Industry. Los respaldos con Drive no tienen botón (2026-11-18).
const test = require('node:test');
const assert = require('node:assert');
const { indexPage } = require('../server/index-page');
const { MODULES } = require('../server/modules');

const canOpenFor = (user) => (m) => !m.allowedUsers || m.allowedUsers.includes(user);
const groups = (html) => [...html.matchAll(/class="grp-t">([^<]+)</g)].map((x) => x[1]);

test('menú: grupos de "Más tableros" en orden; los respaldos con Drive no aparecen ni para el equipo B2B', () => {
  const team = indexPage({ modules: MODULES, basePath: '/b', canOpen: canOpenFor('diego.bracco@despegar.com') });
  assert.deepEqual(groups(team), ['P&amp;L Detail', 'Coming soon', 'Tribus Producto', 'Otros tableros', 'Manual']);
  assert.doesNotMatch(team, /card-hub-drive|card-pnl-accounting-drive|card-pnl-managerial-drive/);
  assert.doesNotMatch(team, /respaldo con Drive/i, 'ni en "Otros tableros" ni en el buscador');

  const other = indexPage({ modules: MODULES, basePath: '/b', canOpen: canOpenFor('otra.persona@despegar.com') });
  assert.deepEqual(groups(other), ['P&amp;L Detail', 'Coming soon', 'Tribus Producto', 'Otros tableros', 'Manual']);
  assert.doesNotMatch(other, /card-hub-drive|card-pnl-accounting-drive|card-pnl-managerial-drive/);
  assert.match(other, /card-cosechas-b2b/);
  // HTML WORLD: hasta el lanzamiento solo el equipo B2B (allowedUsers: EQUIPO_B2B en modules.js); al abrirlo, invertir el primer assert
  assert.match(team, /card-html-world/, 'HTML WORLD abre el grupo Coming soon para el equipo B2B');
  assert.ok(team.indexOf('card-html-world') < team.indexOf('card-b2b2c-tracker'), 'HTML WORLD va primero en Coming soon');
  assert.doesNotMatch(other, /card-html-world/, 'HTML WORLD restringido al equipo B2B hasta el lanzamiento');
});
