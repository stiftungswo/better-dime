FROM ruby:4.0@sha256:cac7ef0b451e3e19621bc7991f8dd0dd045f4ee57fe208ffbd2e23a9cfc38d49

ENV BUNDLER_VERSION=4.0.20
ENV RAILS_ENV=production
ENV RACK_ENV=production

ARG GIT_SHA=unknown
ARG GIT_BRANCH=unknown
ARG BUILD_TIME=unknown
ENV GIT_SHA=$GIT_SHA GIT_BRANCH=$GIT_BRANCH BUILD_TIME=$BUILD_TIME

RUN wget -O /tmp/wait-for-it.sh https://raw.githubusercontent.com/vishnubob/wait-for-it/master/wait-for-it.sh
RUN chmod +x /tmp/wait-for-it.sh

RUN gem install bundler -v "4.0.20" --no-document
RUN apt-get update && apt-get install -y mariadb-client

WORKDIR /apir
COPY Gemfile* ./
COPY . /apir

RUN bundle install --jobs=8

RUN useradd --create-home appuser && chown -R appuser:appuser /apir
USER appuser

EXPOSE 3000
CMD ["bin/rails", "server", "-p", "3000", "-b", "0.0.0.0"]
