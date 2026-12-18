<template>
  <main class="admin-shell login-shell">
    <h1 class="weui-cells__title">后台登录</h1>

    <form class="weui-cells weui-cells_form" aria-label="管理员登录" @submit.prevent="submitLogin">
      <div class="weui-cell">
        <div class="weui-cell__hd"><label class="weui-label" for="admin-username">账号</label></div>
        <div class="weui-cell__bd">
          <input
            id="admin-username"
            v-model="username"
            class="weui-input"
            name="username"
            type="text"
            autocomplete="username"
            aria-label="账号"
            required
          />
        </div>
      </div>
      <div class="weui-cell">
        <div class="weui-cell__hd"><label class="weui-label" for="admin-password">密码</label></div>
        <div class="weui-cell__bd">
          <input
            id="admin-password"
            v-model="password"
            class="weui-input"
            name="password"
            type="password"
            autocomplete="current-password"
            aria-label="密码"
            required
          />
        </div>
      </div>
      <p v-if="loginError" class="login-error" role="alert">{{ loginError }}</p>
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <button type="submit" class="weui-btn weui-btn_primary" :disabled="submitting">登录</button>
        </div>
      </div>
    </form>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { adminLogin } from '../admin/apiClient';

const route = useRoute();
const router = useRouter();
const username = ref('');
const password = ref('');
const loginError = ref('');
const submitting = ref(false);

async function submitLogin(): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  loginError.value = '';
  // Credentials are supplied at runtime from the form and never logged.
  const credentials = { username: username.value.trim(), password: password.value };
  password.value = '';
  try {
    await adminLogin(credentials);
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    await router.replace(redirect);
  } catch (error: unknown) {
    const err = error as { message?: string };
    loginError.value = err.message ?? '登录失败，请稍后重试。';
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.admin-shell {
  max-width: 480px;
  margin: 24px auto;
  padding: 0 16px;
}
.login-error {
  margin: 12px 16px;
}
</style>
