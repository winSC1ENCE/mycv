<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRadioChaptersStore } from "../../stores/chapters";
import CvContact from "../cv/CvContact.vue";
import CvEdu from "../cv/CvEdu.vue";
import CvExp from "../cv/CvExp.vue";
import CvLang from "../cv/CvLang.vue";
import CvRole from "../cv/CvRole.vue";
import CvStack from "../cv/CvStack.vue";
import {
  contactView,
  eduRows,
  expRows,
  languageRows,
  roleView,
  skillLevels,
} from "../cv/stationViews";

/** Show mode: the content of one of the six stations (the station at `index`). */
const props = defineProps<{ index: number }>();
const chapters = useRadioChaptersStore();
const { t } = useI18n();

const model = computed(() => chapters.model);
const lang = computed(() => model.value.lang);
const station = computed(() => model.value.stations[props.index]);

const role = computed(() => roleView(model.value, chapters.person, lang.value, new Date()));
const exp = computed(() => expRows(model.value, lang.value));
const edu = computed(() => eduRows(model.value));
const languages = computed(() => languageRows(lang.value, chapters.profile));
const levels = computed(() => skillLevels(chapters.profile));
const contact = computed(() => contactView(chapters.person, t("radioplayer.view.contact.mail")));
</script>

<template>
  <CvRole v-if="station?.id === 'role'" :view="role" />
  <CvStack v-else-if="station?.id === 'stack'" :levels="levels" />
  <CvExp v-else-if="station?.id === 'exp'" :rows="exp" />
  <CvEdu v-else-if="station?.id === 'edu'" :rows="edu" />
  <CvLang v-else-if="station?.id === 'lang'" :rows="languages" />
  <CvContact v-else-if="station?.id === 'contact'" :links="contact.links" />
</template>
