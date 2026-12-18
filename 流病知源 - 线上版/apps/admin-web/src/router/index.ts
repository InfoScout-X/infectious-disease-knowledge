import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import AdminHomeView from '../views/AdminHomeView.vue';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'admin-home',
    component: AdminHomeView,
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
];

const router = createRouter({
  history: createWebHistory('/admin/'),
  routes,
});

export default router;
