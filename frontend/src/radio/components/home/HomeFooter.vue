<script setup lang="ts">
import { TID } from "../../testids";

defineProps<{
  /** Public contact e-mail; the link is omitted when empty. */
  email?: string;
}>();
</script>

<template>
  <footer class="foot" :data-testid="TID.footer">
    <a v-if="email" :href="`mailto:${email}`" :data-testid="TID.footerMail">
      {{ $t("radiohome.footer.mail") }}
    </a>
  </footer>
</template>
