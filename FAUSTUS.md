# GamerHoard en Faustus

GamerHoard comparte la biblioteca local de videojuegos entre la web, la API REST y las herramientas MCP. Faustus puede buscar y leer juegos, registrar sesiones, actualizar su progreso, consultar estadísticas, gestionar expansiones e importar el catálogo y los logros de una biblioteca de Steam. El catálogo externo requiere una clave configurada en el servidor.

Las herramientas `gamer_get`, `gamer_list` y `gamer_backlog` devuelven `familyUri` para los juegos guardados. Las fichas de catálogo, estudios y listas del navegador también tienen dirección de familia. En la web, una llegada directa enfoca y resalta la ficha. Las listas dependen del almacenamiento del navegador.

La ficha de un juego guardado puede consultar la memoria central para encontrar referencias en las otras aplicaciones. Envía la dirección y el título en todos los ámbitos. El manifiesto declara conjuntos vacíos de escrituras y eventos de conocimiento. Las operaciones disponibles y los detalles HTTP están en [la documentación de la API](docs/API.md).

`GET /api/family/milestones?from=&to=&about=` contesta qué se hizo entre dos fechas, para el anuario del Hub: horas de cada juego mes a mes, primera partida, partidas con nota y lo que entra en la estantería.
