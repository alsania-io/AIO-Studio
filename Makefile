.PHONY: install dev build start preview test lint mcp mcp-test mcp-vendor launchers-install electron-dev electron-build mobile-sync linux-desktop termux-setup termux-build termux-start termux-stop termux-widget clean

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

mcp:
	npm run mcp

mcp-test:
	npm run mcp:test

mcp-vendor:
	npm run mcp:vendor

linux-desktop:
	bash linux/install-linux-desktop.sh

launchers-install:
	bash launchers/install-launchers.sh

electron-dev:
	npm run electron:dev

electron-build:
	npm run electron:build

mobile-sync:
	bash mobile/sync-mobile.sh

termux-setup:
	bash termux/setup-termux.sh

termux-build:
	npm run build:termux

termux-start:
	bash termux/start-termux.sh

termux-stop:
	bash termux/stop-termux.sh

termux-widget:
	bash termux/install-widget.sh

clean:
	npm run clean

