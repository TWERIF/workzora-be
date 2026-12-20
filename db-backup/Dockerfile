FROM postgres:17-alpine
COPY *.sh /usr/local/bin/
COPY *.sql /usr/local/share/db-backup/
RUN sed -i 's/\r$//' /usr/local/bin/*.sh && chmod +x /usr/local/bin/*.sh
ENTRYPOINT []
CMD ["backup-loop.sh"]
