<template>
  <view class="page">
    <mp-form>
      <mp-cells title="极简个人资料（仅昵称与常住地区）">
        <mp-cell title="昵称" :footer="profile?.nickname ?? '未登录'" />
        <mp-cell title="常住地区" :footer="profile?.profile.regionName ?? '未设置'" />
      </mp-cells>
    </mp-form>
    <mp-dialog :show="false" title="授权与数据删除说明" />
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { components } from '@liubing/contracts';

type UserMe = components['schemas']['UserMeResponse'];
const profile = ref<UserMe | null>(null);
</script>
