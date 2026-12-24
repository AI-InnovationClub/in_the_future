/* legacy_chat_mod.c —— CHAT-LEGACY v2.4 的非官方补丁（阿阮留的“后门”来源）
 * 这段代码解释了她为什么能在这个破软件里给你“发文件”。
 * 注意 sanitize() 的实现：它几乎什么都没过滤 —— 这就是漏洞本身。
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* 原版 sanitize()：只去掉换行，其他原样放行（致命） */
static char *sanitize(const char *in) {
    char *out = malloc(strlen(in) + 1);
    size_t j = 0;
    for (size_t i = 0; in[i]; i++) {
        if (in[i] == '\n' || in[i] == '\r') continue;
        out[j++] = in[i];
    }
    out[j] = '\0';
    return out;
}

/* send_msg() 里调用了 system() —— chatd.c:142 的同款问题 */
int send_msg_legacy(const char *user_input) {
    char *clean = sanitize(user_input);
    char cmd[512];
    snprintf(cmd, sizeof(cmd),
             "chatd enqueue --from seasons --to ruan --payload \"%s\"", clean);
    /* ❌ 危险：未过滤的输入被拼进 system() */
    int rc = system(cmd);   /* <- chatd.c:142 system() with unsanitized input */
    free(clean);
    return rc;
}

int main(void) {
    /* 演示：正常消息能发；带 ; 或 $( ) 的输入会触发注入 */
    send_msg_legacy("hello from 2019");
    return 0;
}
