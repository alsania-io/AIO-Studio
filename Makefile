.PHONY: install dev build start preview test lint linux-desktop termux-setup termux-build termux-start termux-stop termux-widget clean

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

