const { f_select } = require("./MasterModule");

/** Active states and cities (small tables) for the dropdowns of any form. */
const listStates = async () => (await f_select("state_id AS id, state_name AS name", "public.md_state", "status = '1'", "ORDER BY state_name")).rows;
const listCities = async () => (await f_select("city_id AS id, state_id AS \"stateId\", city AS name", "public.md_city", "status = '1'", "ORDER BY city")).rows;

/** Does this city belong to this state? (guards against a tampered form) */
const cityBelongsToState = async (cityId, stateId) =>
  (await f_select("1", "public.md_city", "city_id = $1 AND state_id = $2", "", [cityId, stateId])).rowCount > 0;

module.exports = { listStates, listCities, cityBelongsToState };
