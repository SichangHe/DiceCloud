import { assert } from 'chai';
import {
  allMutations, allUpdates, createTestCreature, getRandomIds, removeAllCreaturesAndProps, TestCreature,
} from '/imports/api/engine/action/functions/actionEngineTest.testFn';
import EngineActions from '/imports/api/engine/action/EngineActions';
import applyAction from '/imports/api/engine/action/functions/applyAction';
import inputProvider from '/imports/api/engine/action/functions/userInput/inputProviderForTests.testFn';

const [creatureId, hitPointsId, d10Id, d6Id] = getRandomIds(4);

const creature: TestCreature = {
  _id: creatureId,
  props: [
    { type: 'attribute', attributeType: 'ability', variableName: 'constitution', baseValue: { calculation: '14' } },
    {
      _id: hitPointsId, type: 'attribute', attributeType: 'healthBar', variableName: 'hitPoints',
      baseValue: { calculation: '30' }, damage: 12,
    },
    {
      _id: d6Id, type: 'attribute', attributeType: 'hitDice', hitDiceSize: 'd6', variableName: 'd6HitDice',
      baseValue: { calculation: '3' },
    },
    {
      _id: d10Id, type: 'attribute', attributeType: 'hitDice', hitDiceSize: 'd10', variableName: 'd10HitDice',
      baseValue: { calculation: '2' }, damage: 1,
    },
  ],
};

async function shortRest(userInput = inputProvider) {
  const _id = await EngineActions.insertAsync({
    creatureId, results: [], taskCount: 0,
    task: { subtaskFn: 'reset', targetIds: [creatureId], eventName: 'shortRest' },
  });
  const action = await EngineActions.findOneAsync(_id);
  if (!action) throw 'Action is expected to exist';
  await applyAction(action, userInput, { simulate: true });
  const damage = Object.fromEntries(allUpdates(action).map(u => [u.propId, u.inc?.damage]));
  return { action, damage };
}

describe('Short rest', function () {
  this.timeout(8000);

  before(async function () {
    await removeAllCreaturesAndProps();
    await createTestCreature(creature);
  });

  it('rolls hit dice until full health, without healing more', async function () {
    const { action, damage } = await shortRest();
    // d10: 5 + 2, then d6: 3 + 2, which makes 12
    assert.deepEqual(damage, { [d10Id]: 1, [d6Id]: 1, [hitPointsId]: -12 });
    const rolls = allMutations(action).flatMap(m => m.contents ?? []).filter(c => c.name === 'Hit Die');
    assert.deepEqual(rolls.map(c => c.value), ['1d10 [5] +2 = **7** healing', '1d6 [3] +2 = **5** healing']);
  });

  it('keeps the dice the player does not spend', async function () {
    const asked: any[] = [];
    const { damage } = await shortRest({
      ...inputProvider,
      async hitDie(params) {
        asked.push(params);
        return asked.length === 1 ? d6Id : '';
      },
    });
    assert.deepEqual(damage, { [d6Id]: 1, [hitPointsId]: -5 });
    assert.deepEqual(asked.map(p => p.health), [18, 23]);
    assert.deepEqual(asked[1].dice.map(d => [d.size, d.left, d.bonus]), [['d10', 1, 2], ['d6', 2, 2]]);
  });
});
