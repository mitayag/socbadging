FROM node:22-bookworm AS node_runtime

FROM ubuntu:24.04
COPY --from=node_runtime /usr/local /usr/local
RUN ln -sf /usr/local/bin/node /usr/bin/node \
  && apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    docker-compose-v2 \
    docker.io \
    iproute2 \
    systemd \
    systemd-sysv \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/* \
  && systemctl enable docker.service

STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
