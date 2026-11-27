ARG AGENT_UID=1000
ARG AGENT_GID=1000

RUN groupadd -o -g $AGENT_GID agent && useradd -o -u $AGENT_UID -g $AGENT_GID -d /home/agent -m -s /bin/bash agent
USER ${AGENT_UID}:${AGENT_GID}

RUN curl -fsSL https://claude.ai/install.sh | bash

ENV PATH="/home/agent/.local/bin:$PATH"

WORKDIR /home/agent

ENTRYPOINT ["sleep", "infinity"]
