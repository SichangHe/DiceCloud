// Slot filler conditions resolve asynchronously, so cache each result on the
// component and let Vue recompute once it arrives.
import evaluateFillerCondition from '/imports/api/builder/evaluateFillerCondition';

/**
 * Returns `{ ok: true }`, `{ ok: false, error }`, or undefined while the
 * condition is still being resolved. `vm.conditionResults` must be reactive.
 */
export default function checkCondition(vm, condition, variables) {
  if (condition in vm.conditionResults) return vm.conditionResults[condition];
  evaluateFillerCondition(condition, variables).then(result => {
    vm.$set(vm.conditionResults, condition, result);
  });
}
