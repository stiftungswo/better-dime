FROM ruby:3.4@sha256:91a3d72825fc895c2dc4a3216a5c354e67a6989ae1d009229bb6904d25ac9bf0

ENV BUNDLER_VERSION=2.6.2
ENV RAILS_ENV=production
ENV RACK_ENV=production

ARG GIT_SHA=unknown
ARG GIT_BRANCH=unknown
ARG BUILD_TIME=unknown
ENV GIT_SHA=$GIT_SHA GIT_BRANCH=$GIT_BRANCH BUILD_TIME=$BUILD_TIME

RUN wget -O /tmp/wait-for-it.sh https://raw.githubusercontent.com/vishnubob/wait-for-it/master/wait-for-it.sh
RUN chmod +x /tmp/wait-for-it.sh

RUN gem install bundler -v "2.6.2" --no-document
RUN apt-get update && apt-get install -y mariadb-client

WORKDIR /apir
COPY Gemfile* ./
COPY . /apir

RUN bundle install --jobs=8

RUN useradd --create-home appuser && chown -R appuser:appuser /apir
USER appuser

EXPOSE 3000
CMD ["bin/rails", "server", "-p", "3000", "-b", "0.0.0.0"]
