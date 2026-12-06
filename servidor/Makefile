PIEZAS := $(wildcard agente web)

.PHONY: test lint

test:
	@for pieza in $(PIEZAS); do $(MAKE) -C $$pieza test || exit 1; done

lint:
	@for pieza in $(PIEZAS); do $(MAKE) -C $$pieza lint || exit 1; done
