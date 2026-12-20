import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import AdminHomeView from '../views/AdminHomeView.vue';
import AdminLoginView from '../views/AdminLoginView.vue';
import DynamicsReviewView from '../views/DynamicsReviewView.vue';
import KnowledgeArticlesView from '../views/KnowledgeArticlesView.vue';
import KnowledgeVersionView from '../views/KnowledgeVersionView.vue';
import SourceRunsView from '../views/SourceRunsView.vue';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'admin-home',
    component: AdminHomeView,
  },
  {
    path: '/dynamics/review',
    name: 'admin-dynamics-review',
    component: DynamicsReviewView,
  },
  {
    path: '/knowledge',
    name: 'admin-knowledge',
    component: KnowledgeArticlesView,
  },
  {
    path: '/knowledge/:articleId/versions/:version',
    name: 'admin-knowledge-version',
    component: KnowledgeVersionView,
  },
  {
    path: '/sources/runs',
    name: 'admin-source-runs',
    component: SourceRunsView,
  },
  {
    path: '/login',
    name: 'admin-login',
    component: AdminLoginView,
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
