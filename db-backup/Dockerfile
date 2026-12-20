FROM postgres:17-alpine
COPY *.sh /usr/local/bin/
RUN sed -i 's/\r$//' /usr/local/bin/*.sh && chmod +x /usr/local/bin/*.sh
ENTRYPOINT []
CMD ["backup-loop.sh"]
