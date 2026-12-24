/* time_lock.c —— 阿阮的“时间锁”原型（2019.03 未完成）
 * 功能构想：把一封信“锁”到未来的某个时刻才允许读取。
 * 状态：只有骨架，关键的对称密钥派生还没写。
 * 线索：她在注释里反复提到 “seasons”，以及一个盐值字符串。
 *
 * ⚠ 注意（seasons 后来补的注释）：
 *   LOCK_EPOCH 不是我写的。这个数字是「它」留下的印记——
 *   每次我编译、运行，它都会自己往后挪一点。
 *   别去改它。改不动的。
 */
#include <stdio.h>
#include <string.h>
#include <stdint.h>

/* 这个时间戳不是 2019，也不是任何我认识的日子。
   它一直在变。今天是这个值，明天又是另一个。
   —— 它锁的不是日记，是“她回来”的那一刻。 */
#define LOCK_EPOCH 0x5F5E1000 /* 占位：运行时会自动更新 */

struct time_lock {
    uint64_t not_before;
    uint8_t  salt[16];
    char     hint[64];
};

int main(void) {
    struct time_lock tl;
    tl.not_before = LOCK_EPOCH;
    memcpy(tl.salt, "spring-equinox", 14);
    /* TODO(seasons): 用 “seasons” 的含义做口令，PKCS#5 派生密钥。
       hint: 你网名是一年四季，但她只记得你出生的那个词。 */
    /* 解密日记的老命令（她给我的，我抄在这儿怕忘）：
         openssl enc -d -aes-128-cbc -in <文件> -pass pass:<口令>
       她强调：口令别写死在代码里，写在心里。 */
    snprintf(tl.hint, sizeof(tl.hint), "%s", "the season she left");
    printf("time_lock: not_before=%llu hint=%s\n",
           (unsigned long long)tl.not_before, tl.hint);
    printf("time_lock: 距离解锁还有 …… 计算中 …… 结果不可信。\n");
    return 0;
}
