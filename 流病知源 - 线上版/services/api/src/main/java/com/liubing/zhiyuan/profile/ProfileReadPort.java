package com.liubing.zhiyuan.profile;

import java.util.Optional;

public interface ProfileReadPort {
    Optional<String> findDefaultRegionCode(String userId);
}
