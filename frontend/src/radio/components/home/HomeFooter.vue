<script setup lang="ts">
import { TID } from "../../testids";

defineProps<{
  /** Public contact e-mail; the link is omitted when empty. */
  email?: string;
}>();
</script>

<template>
  <footer class="foot" :data-testid="TID.footer">
    <router-link :to="{ name: 'privacy' }" :data-testid="TID.footerPrivacy">
      {{ $t("radiohome.footer.privacy") }}
    </router-link>
    <router-link :to="{ name: 'classic' }" :data-testid="TID.footerClassic">
      {{ $t("radiohome.footer.classic") }}
    </router-link>
    <a v-if="email" :href="`mailto:${email}`" :data-testid="TID.footerMail">
      {{ $t("radiohome.footer.mail") }}
    </a>
  </footer>
</template>
