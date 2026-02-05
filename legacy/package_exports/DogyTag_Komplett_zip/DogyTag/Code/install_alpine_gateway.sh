#!/bin/sh
set -eu

# DogyTag Gateway install (Alpine Linux)
apk update
apk add python3 py3-pip
pip3 install pyserial

mkdir -p /opt/dogytag_gateway/{bin,config,logs}
cp ./gateway_listener.py /opt/dogytag_gateway/bin/gateway_listener.py
cp ./gateway.json /opt/dogytag_gateway/config/gateway.json
cp ./params.json /opt/dogytag_gateway/config/params.json

chmod +x /opt/dogytag_gateway/bin/gateway_listener.py

# OpenRC service
cp ./openrc_dogytag-gateway /etc/init.d/dogytag-gateway
chmod +x /etc/init.d/dogytag-gateway
rc-update add dogytag-gateway default
rc-service dogytag-gateway start

echo "Installed. Logs: /opt/dogytag_gateway/logs/"
