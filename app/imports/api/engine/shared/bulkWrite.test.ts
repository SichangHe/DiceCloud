import '/imports/api/simpleSchemaConfig';
import { assert } from 'chai';
import CreatureProperties from '/imports/api/creature/creatureProperties/CreatureProperties';
import bulkWrite from '/imports/api/engine/shared/bulkWrite';

describe('Bulk write', function () {
  it('deletes when it writes one operation at a time, as the browser does', async function () {
    const _id = Random.id();
    const root = { collection: 'creatures', id: Random.id() };
    CreatureProperties.insert({ _id, type: 'folder', name: 'gone', left: 1, right: 2, tags: [], root } as any);
    await bulkWrite([{ deleteOne: { filter: { _id } } }], CreatureProperties, true);
    assert.isUndefined(CreatureProperties.findOne(_id));
  });
});
