FROM neurodebian:nd20.04-non-free

SHELL ["/bin/bash", "-c"]

ENV DEBIAN_FRONTEND noninteractive
ARG NODE_MAJOR=20
ARG BIDS_VERSION=v1.11.1

RUN apt update && \
    apt-get update && apt-get upgrade -y

RUN apt update && apt install -y parallel python3 python3-pip tree curl unzip git jq python libgl-dev python-numpy bc detox

RUN pip3 install numpy==1.23.0 nibabel==4.0.0 pandas matplotlib pyyaml==5.4.1 pydicom==2.3.1 natsort pydeface && \
    pip3 install quickshear mne mne-bids 'pypet2bids>=1.5.1' bidsschematools

# Install pypet2bids
#RUN git clone https://github.com/openneuropet/PET2BIDS && \
#    cd PET2BIDS && make installpoetry buildpackage installpackage

RUN curl -fsSL https://deno.land/install.sh | sh \
    && ln -sf "$HOME/.deno/bin/deno" /usr/local/bin/deno \
    && deno --version
ENV PATH="$HOME/.deno/bin:$PATH"

RUN apt-get install -y build-essential pkg-config cmake git pigz rename zstd libopenjp2-7 libgdcm-tools wget libopenblas-dev && \
    apt-get clean -y && apt-get autoclean -y && apt-get autoremove -y

RUN touch /.pet2bidsconfig && chown 1001:1001 /.pet2bidsconfig

RUN echo "DEFAULT_METADATA_JSON=/usr/local/lib/python3.8/dist-packages/pypet2bids/template_json.json" > /.pet2bidsconfig

RUN mkdir -p /usr/local/fsl && \
    git clone https://github.com/dlevitas/FSL_binaries /usr/local/fsl && \
    rm -rf /usr/local/fsl/README.md && \
    mkdir -p /usr/local/fsl/data/standard && \
    mv /usr/local/fsl/bin/MNI152_T1_2mm_brain.nii.gz /usr/local/fsl/data/standard

ENV FSLDIR=/usr/local/fsl
ENV PATH=$PATH:$FSLDIR/bin
ENV FSLOUTPUTTYPE=NIFTI_GZ

RUN apt-get update \
    && apt-get install -y ca-certificates curl gnupg \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg

RUN echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_$NODE_MAJOR.x nodistro main" | tee /etc/apt/sources.list.d/nodesource.list

RUN apt-get update \
    && apt-get install nodejs -y

RUN cd /tmp && curl -fLO https://github.com/rordenlab/dcm2niix/releases/latest/download/dcm2niix_lnx.zip \
    && unzip /tmp/dcm2niix_lnx.zip \
    && mv dcm2niix /usr/local/bin

RUN mkdir -p /app

# Get bids-specification from github
RUN cd /app && git clone https://github.com/bids-standard/bids-specification && \
    cd bids-specification && git checkout tags/$BIDS_VERSION

# NITRC serves an anti-bot page to automated downloads. Pin the matching ROBEX 1.2 archive.
ADD --checksum=sha256:879e84182fa532d4fd03589d87dad35f625ddcbb2f5eea68f5ec801103306769 \
    https://raw.githubusercontent.com/neuroneural/nshor_docker/741d66e68d5420523bb8c71a1b91cdf22577a53e/ROBEXv12.linux64.tar.gz /ROBEXv12.linux64.tar.gz
RUN tar -xzf /ROBEXv12.linux64.tar.gz
ENV PATH /ROBEX:$PATH

ENV NODE_PATH $NVM_DIR/v$NODE_VERSION/lib/node_modules
ENV PATH $NVM_DIR/v$NODE_VERSION/bin:$PATH
ENV PATH="$HOME/.deno/bin:$PATH"
ENV NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=20000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=120000 \
    NPM_CONFIG_FETCH_TIMEOUT=300000 \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false

#install bids-validator
RUN npm install -g npm@9.5.1
RUN deno compile -ERWN -o /usr/local/bin/bids-validator jsr:@bids/validator && /usr/local/bin/bids-validator --version

# move copy to last step to save time on container rebuilding
COPY . /app

# Install everything in the API folder as well
WORKDIR /app/api
RUN cp /app/package.json /app/api/ && npm install
RUN npx tsc

# install source code from local
WORKDIR /app/handler
RUN npm -g install pm2
RUN npm install
RUN npx tsc
