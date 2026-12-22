import { has } from 'lodash';
import { resolveCalculationNode } from '/imports/api/engine/computation/computeComputation/computeByType/computeCalculation';

// 🧑 "I want a proper builder that you can revisit"
export async function pointBuyCost(cost, value, scope = {}) {
  const calculation = EJSON.clone(cost);
  calculation._parseLevel = 'reduce';
  await resolveCalculationNode(calculation, calculation.parseNode, { ...scope, value });
  return calculation;
}

export default async function computePointBuy(computation, node) {
  const prop = node.data;
  const min = has(prop, 'min.value') ? prop.min.value : null;
  const max = has(prop, 'max.value') ? prop.max.value : null;
  prop.spent = 0;
  for (const row of prop.values || []) {
    row.spent = 0;
    if (row.value === undefined) return;

    // Check min and max
    if (min !== null && row.value < min) {
      row.value = min;
    }
    if (max !== null && row.value > max) {
      row.value = max;
    }
    // Evaluate the cost function
    const cost = row.cost || prop.cost;
    if (!cost?.parseNode) return;
    const costFunction = await pointBuyCost(cost, row.value, computation.scope);
    // Write calculation errors
    costFunction.errors?.forEach(error => {
      if (error?.message) {
        row.errors = row.errors || [];
        error.message = 'Cost calculation error.\n' + error.message;
        row.errors.push(error);
      }
    });
    if (Number.isFinite(costFunction.valueNode?.value)) {
      row.spent = costFunction.valueNode.value;
      prop.spent += row.spent;
    }
  }
  prop.pointsLeft = (prop.total?.value || 0) - (prop.spent || 0);
  if (prop.spent > prop.total?.value) {
    prop.errors = prop.errors || [];
    prop.errors.push({
      type: 'pointBuyError',
      message: 'Spent more than total points available',
    });
  }
}
