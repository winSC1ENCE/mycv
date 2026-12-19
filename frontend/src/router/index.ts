import { createRouter, createWebHistory } from "vue-router";
import { useAuthStore } from "@/stores/auth";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/",
      name: "home",
      component: () => import("@/radio/views/RadioView.vue"),
      meta: { layout: "radio" },
    },
    // Removed start page; the server answers 301, this is the client-side fallback (#173).
    { path: "/classic", redirect: "/" },
    { path: "/radio", redirect: "/" },
    {
      path: "/login",
      name: "login",
      component: () => import("@/views/LoginView.vue"),
      meta: { layout: "admin" },
    },
    {
      path: "/datenschutz",
      name: "privacy",
      component: () => import("@/radio/views/RadioPrivacyView.vue"),
      meta: { layout: "radio" },
    },
    {
      path: "/admin",
      component: () => import("@/views/admin/AdminLayout.vue"),
      meta: { requiresAuth: true, layout: "admin" },
      children: [
        {
          path: "",
          name: "admin-overview",
          component: () => import("@/views/admin/overview/AdminOverviewView.vue"),
        },
        {
          path: "kapitel",
          name: "admin-chapters",
          component: () => import("@/views/admin/chapters/AdminChaptersView.vue"),
        },
        {
          path: "kapitel/:id",
          name: "admin-chapter",
          component: () => import("@/views/admin/chapters/AdminChapterDetailView.vue"),
        },
        {
          path: "stack",
          name: "admin-stack",
          component: () => import("@/views/admin/stack/AdminStackView.vue"),
        },
        {
          path: "person",
          name: "admin-person",
          component: () => import("@/views/admin/person/AdminPersonView.vue"),
        },
        {
          path: "design",
          name: "admin-design",
          component: () => import("@/views/admin/design/AdminDesignView.vue"),
        },
        {
          path: "bewerbungen",
          name: "admin-applications",
          component: () => import("@/views/admin/applications/AdminApplicationsView.vue"),
        },
        {
          path: "bewerbungen/:id",
          name: "admin-application",
          component: () => import("@/views/admin/applications/AdminApplicationDetailView.vue"),
        },
        {
          path: "medien",
          name: "admin-media",
          component: () => import("@/views/admin/media/AdminMediaView.vue"),
        },
        {
          path: "rechtliches",
          name: "admin-legal",
          component: () => import("@/views/admin/legal/AdminLegalView.vue"),
        },
        {
          path: "audio",
          name: "admin-audio",
          component: () => import("@/views/admin/audio/AdminAudioView.vue"),
        },
        {
          path: "zugangslinks",
          name: "admin-access",
          component: () => import("@/views/admin/access/AdminAccessLinksView.vue"),
        },
        // Old admin paths (before U3) lead to the matching new page.
        { path: "dashboard", redirect: { name: "admin-overview" } },
        { path: "skills", redirect: { name: "admin-stack" } },
        { path: "technologies", redirect: { name: "admin-stack" } },
        { path: "certificates", redirect: { name: "admin-chapters" } },
        { path: "social-links", redirect: { name: "admin-person" } },
        { path: "access-keys", redirect: { name: "admin-access" } },
        { path: "readmes", redirect: { name: "admin-applications" } },
        { path: "letters", redirect: { name: "admin-applications" } },
        { path: "chapters", redirect: { name: "admin-chapters" } },
        {
          path: "chapters/:id",
          redirect: (to) => ({ name: "admin-chapter", params: { id: to.params.id } }),
        },
      ],
    },
    {
      path: "/:pathMatch(.*)*",
      name: "not-found",
      component: () => import("@/views/NotFoundView.vue"),
    },
  ],
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition;
    if (to.hash) return { el: to.hash, behavior: "smooth" };
    return { top: 0 };
  },
});

router.beforeEach(async (to) => {
  if (to.meta.requiresAuth) {
    const auth = useAuthStore();
    await auth.init();
    if (!auth.isAuthenticated) {
      return { name: "login", query: { next: to.fullPath } };
    }
  }
});

export default router;
