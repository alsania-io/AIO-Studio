.PHONY: test vendor pack-dry

vendor:
	sh scripts/vendor.sh

test:
	node --test tests/handlers.test.js

pack-dry:
	npm pack --dry-run
