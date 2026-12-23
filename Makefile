.PHONY: up restart idx eval health chunks logs conn chat migrate tables

up:
	./ragctl up

restart:
	./ragctl restart

idx:
	./ragctl index

eval:
	./ragctl eval

health:
	./ragctl health

chunks:
	./ragctl chunks

migrate:
	./ragctl migrate

tables:
	./ragctl tables

logs:
	./ragctl logs

conn:
	./ragctl conn

chat:
	./ragctl chat "$(q)"