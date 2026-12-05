COMPONENTES := $(wildcard servidor web escritorio reloj despliegue)

.PHONY: test lint

test:
	@for componente in $(COMPONENTES); do $(MAKE) -C $$componente test || exit 1; done

lint:
	@for componente in $(COMPONENTES); do $(MAKE) -C $$componente lint || exit 1; done
