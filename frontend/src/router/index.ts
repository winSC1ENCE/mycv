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
      meta: { requiresAuth: true },
      children: [
        { path: "", redirect: "/admin/dashboard" },
        {
          path: "chapters",
          name: "admin-chapters",
          component: () => import("@/views/admin/chapters/AdminChaptersView.vue"),
        },
        {
          path: "dashboard",
          name: "admin-dashboard",
          component: () => import("@/views/admin/AdminDashboardView.vue"),
        },
        {
          path: "person",
          name: "admin-person",
          component: () => import("@/views/admin/AdminPersonView.vue"),
        },
        {
          path: "skills",
          name: "admin-skills",
          component: () => import("@/views/admin/AdminSkillsView.vue"),
        },
        {
          path: "certificates",
          name: "admin-certificates",
          component: () => import("@/views/admin/AdminCertificatesView.vue"),
        },
        {
          path: "technologies",
          name: "admin-technologies",
          component: () => import("@/views/admin/AdminTechnologiesView.vue"),
        },
        {
          path: "social-links",
          name: "admin-social-links",
          component: () => import("@/views/admin/AdminSocialLinksView.vue"),
        },
        {
          path: "access-keys",
          name: "admin-access-keys",
          component: () => import("@/views/admin/AdminAccessKeysView.vue"),
        },
        {
          path: "readmes",
          name: "admin-readmes",
          component: () => import("@/views/admin/AdminReadmesView.vue"),
        },
        {
          path: "letters",
          name: "admin-letters",
          component: () => import("@/views/admin/AdminLettersView.vue"),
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
