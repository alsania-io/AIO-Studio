.PHONY: install dev build start preview test lint linux-desktop clean

install:
	npm install

dev:
	npm run dev

build:
	npm run build

start:
	PIPEWIRE_LATENCY=$${PIPEWIRE_LATENCY:-256/48000} NODE_ENV=production node server.js

preview:
	npm run preview

test:
	npm run test

lint:
	npm run lint

linux-desktop:
	bash linux/install-linux-desktop.sh

clean:
	npm run clean
