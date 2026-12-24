#!/bin/sh
set -eu

image_repo=${1:?请指定镜像仓库，例如 registry.example.com/group/project}
found=0

# Dockerfile 中的 COPY 路径相对于题目目录，而不是 docker/ 目录。
for dockerfile in docker/Dockerfile */docker/Dockerfile; do
    [ -f "$dockerfile" ] || continue
    context=${dockerfile%/docker/Dockerfile}
    if [ "$dockerfile" = docker/Dockerfile ]; then
        context=.
        tag=latest
    else
        tag="${context}-latest"
    fi

    image="$image_repo:$tag"
    printf '>>> 构建 %s（%s）\n' "$image" "$dockerfile"
    # 私有 GitLab Registry 不支持 Buildx 的证明清单。
    docker buildx build --provenance=false --sbom=false --load \
        -t "$image" -f "$dockerfile" "$context"
    docker push "$image"
    found=1
done

if [ "$found" -eq 0 ]; then
    printf '%s\n' '未找到 docker/Dockerfile 或 */docker/Dockerfile，构建中止' >&2
    exit 1
fi
