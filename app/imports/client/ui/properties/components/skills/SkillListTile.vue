<template lang="html">
  <v-list-item
    class="skill-list-tile pl-0"
    style="min-height: 30px;"
    v-on="hasClickListener ? {click} : {}"
  >
    <v-list-item-content class="py-0">
      <v-list-item-title class="d-flex align-center">
        <v-btn
          v-if="!hideModifier"
          text
          tile
          :loading="checkLoading"
          :disabled="!context.editPermission"
          :data-id="`check-btn-${model._id}`"
          class="pl-3 pr-2 prof-mod mr-1 flex-shrink-0"
          @click.stop="check"
        >
          <proficiency-icon
            :value="model.proficiency"
            class="prof-icon"
          />
          <div class="prof-mod">
            {{ displayedModifier }}
          </div>
          <v-icon
            v-if="model.advantage > 0"
            size="20px"
          >
            mdi-chevron-double-up
          </v-icon>
          <v-icon
            v-if="model.advantage < 0"
            size="20px"
          >
            mdi-chevron-double-down
          </v-icon>
        </v-btn>
        <proficiency-icon
          v-else
          :value="model.proficiency"
          class="prof-icon ml-3 mr-2"
        />
        <span
          v-if="model.ability && abilityShort"
          class="ability-chip mr-2 flex-shrink-0"
          :style="{ color: abilityColorValue, borderColor: abilityColorValue }"
        ><v-icon
          x-small
          class="ability-chip-icon"
          :style="{ color: abilityColorValue }"
        >{{ abilityIconValue }}</v-icon>{{ abilityShort }}</span>
        <div class="text-truncate">
          {{ model.name }}
          <template v-if="model.conditionalBenefits && model.conditionalBenefits.length">
            *
          </template>
          <template v-if="'passiveBonus' in model">
            ({{ passiveScore }})
          </template>
        </div>
      </v-list-item-title>
    </v-list-item-content>
  </v-list-item>
</template>

<script lang="js">
import ProficiencyIcon from '/imports/client/ui/properties/shared/ProficiencyIcon.vue';
import numberToSignedString from '/imports/api/utility/numberToSignedString';
import doAction from '/imports/client/ui/creature/actions/doAction';
import { snackbar } from '/imports/client/ui/components/snackbars/SnackbarQueue';
import { abilityColor, abilityIcon, abilityShortName } from '/imports/client/ui/utility/statColors';

export default {
  components: {
    ProficiencyIcon,
  },
  inject: {
    context: {
      default: {},
    },
  },
  props: {
    model: {
      type: Object,
      required: true,
    },
    hideModifier: Boolean,
  },
  data() {
    return {
      checkLoading: false,
    }
  },
  computed: {
    displayedModifier() {
      let mod = this.model.value;
      if (this.model.fail) {
        return 'fail';
      } else {
        return numberToSignedString(mod);
      }
    },
    hasClickListener() {
      return this.$listeners && this.$listeners.click
    },
    abilityColorValue() {
      return abilityColor(this.model.ability);
    },
    abilityIconValue() {
      return abilityIcon(this.model.ability);
    },
    abilityShort() {
      return abilityColor(this.model.ability) && abilityShortName(this.model.ability);
    },
    passiveScore() {
      return 10 + this.model.value + this.model.passiveBonus;
    }
  },
  methods: {
    click(e) {
      this.$emit('click', e);
    },
    check() {
      this.checkLoading = true;
      doAction({
        creatureId: this.model.root.id,
        $store: this.$store, 
        elementId: `check-btn-${this.model._id}`, 
        task: {
          subtaskFn: 'check',
          targetIds: [this.model.root.id],
          advantage: this.model.advantage,
          skillVariableName: this.model.variableName,
          abilityVariableName: this.model.ability,
          dc: null,
        },
      }).catch(error => {
        snackbar({ text: error.reason || error.message || error.toString() });
        console.error(error);
      }).finally(() => {
        this.checkLoading = false;
      });
    },
  }
}
</script>

<style lang="css" scoped>
.ability-chip {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  border: 1px solid;
  border-radius: 4px;
  padding: 0 3px;
  line-height: 15px;
}

.ability-chip-icon {
  margin-right: 1px;
  vertical-align: -1px;
}

.prof-icon {
  min-width: 30px;
}

.prof-mod {
  min-width: 32px;
}

.v-icon.theme--light {
  color: rgba(0, 0, 0, 0.54) !important;
}
</style>
